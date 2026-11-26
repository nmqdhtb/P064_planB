#!/usr/bin/env python3
"""Convert PDF pages or ordered PowerPoint slides into sections for the Tri Thức importer."""
import argparse
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET


class ImportFailure(Exception):
    pass


def selected_pages(value):
    match = re.fullmatch(r'([1-9]\d{0,4})(?:-([1-9]\d{0,4}))?', value)
    if match:
        start = int(match[1])
        end = int(match[2] or match[1])
        if 0 <= end - start < 48:
            return start, end
    raise argparse.ArgumentTypeError('Dùng phạm vi như 2-15, tối đa 48 trang hoặc trang chiếu.')


def page_range(count, selection):
    start, end = selection or (1, count)
    if start > count or end > count:
        raise ImportFailure(f'Tài liệu chỉ có {count} trang hoặc trang chiếu.')
    if end - start >= 48:
        raise ImportFailure('Hơn 48 mục. Hãy chia tài liệu bằng --pages 1-48 rồi --pages 49-…')
    return range(start, end + 1)


def read_xml(archive, name):
    info = archive.getinfo(name)
    if info.file_size > 3_000_000 or info.flag_bits & 1:
        raise ImportFailure('Thành phần XML quá lớn hoặc đã được mã hóa.')
    raw = archive.read(info)
    if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
        raise ImportFailure('XML có khai báo thực thể không được hỗ trợ.')
    return ET.fromstring(raw)


def local_name(tag):
    return tag.rsplit('}', 1)[-1]


def pptx_pages(source, selection):
    with zipfile.ZipFile(source) as archive:
        entries = archive.infolist()
        if len(entries) > 5000 or sum(item.file_size for item in entries) > 256_000_000:
            raise ImportFailure('Gói PowerPoint vượt giới hạn 5.000 thành phần hoặc 256 MB khi giải nén.')
        manifest = read_xml(archive, 'ppt/presentation.xml')
        relationships = read_xml(archive, 'ppt/_rels/presentation.xml.rels')
        targets = {rel.get('Id'): rel.get('Target', '') for rel in relationships
                   if rel.get('Type', '').endswith('/slide') and rel.get('TargetMode') != 'External'}
        order = manifest.findall('./{*}sldIdLst/{*}sldId')
        for number in page_range(len(order), selection):
            relation = next((v for k, v in order[number - 1].attrib.items() if k.startswith('{') and local_name(k) == 'id'), None)
            target = targets.get(relation, '')
            name = target.lstrip('/') if target.startswith('/') else 'ppt/' + target
            if not re.fullmatch(r'ppt/slides/[^/\\:]+\.xml', name):
                raise ImportFailure(f'Không xác định được nội dung trang chiếu {number}.')
            slide = read_xml(archive, name)
            paragraphs = []
            for para in slide.iterfind('.//{*}p'):
                runs = []
                for part in para.iter():
                    tag = local_name(part.tag)
                    if tag == 't':
                        runs.append(part.text or '')
                    elif tag in ('br', 'tab'):
                        runs.append('\n' if tag == 'br' else '\t')
                paragraphs.append(''.join(runs))
            yield number, '\n'.join(paragraphs)


def run_tool(args):
    # Keep external utilities bounded even with malformed local input.
    limit_options = {}
    if sys.platform != 'win32':
        import resource
        def limit_output():
            maximum = 24_000_000
            soft, hard = resource.getrlimit(resource.RLIMIT_FSIZE)
            limit = min([maximum] + [x for x in (soft, hard) if x != resource.RLIM_INFINITY])
            resource.setrlimit(resource.RLIMIT_FSIZE, (limit, hard))
        limit_options['preexec_fn'] = limit_output
    try:
        result = subprocess.run(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                timeout=45, check=False, **limit_options)
    except subprocess.TimeoutExpired as error:
        raise ImportFailure(f'{args[0]} vượt thời gian xử lý 45 giây.') from error
    if result.returncode:
        raise ImportFailure(f'{args[0]} không đọc được dữ liệu. Kiểm tra tệp, quyền đọc và gói ngôn ngữ nếu dùng OCR.')


def ocr_page(source, number, temp):
    if not shutil.which('pdftoppm') or not shutil.which('tesseract'):
        raise ImportFailure('OCR cần pdftoppm và Tesseract kèm dữ liệu ngôn ngữ vie, eng.')
    image = temp / 'scan'
    run_tool(['pdftoppm', '-f', str(number), '-l', str(number), '-singlefile', '-gray', '-scale-to',
              '2200', '-png', str(source), str(image)])
    output = temp / 'ocr'
    run_tool(['tesseract', str(image.with_suffix('.png')), str(output), '-l', 'vie+eng'])
    text = output.with_suffix('.txt')
    if text.stat().st_size > 250_000:
        raise ImportFailure(f'Kết quả OCR trang {number} vượt giới hạn của Hub.')
    return text.read_text(encoding='utf-8')


def pdf_pages(source, selection, ocr, temp):
    if shutil.which('pdftotext'):
        start, end = selection or (1, 49)
        output = temp / 'pages.txt'
        run_tool(['pdftotext', '-f', str(start), '-l', str(end), '-enc', 'UTF-8', str(source), str(output)])
        if output.stat().st_size > 2_000_000:
            raise ImportFailure('Văn bản quá dài. Hãy chọn ít trang hơn với --pages.')
        pages = output.read_text(encoding='utf-8').split('\f')
        if pages and not pages[-1].strip():
            pages.pop()  # Poppler appends a page break to the final requested page.
        if selection and len(pages) != end - start + 1:
            raise ImportFailure('Phạm vi đã chọn vượt quá số trang trong PDF.')
        if len(pages) > 48:
            raise ImportFailure('PDF có hơn 48 trang. Hãy chọn một phần bằng --pages.')
        numbered = enumerate(pages, start)
    else:
        try:
            from pypdf import PdfReader
        except ImportError as error:
            raise ImportFailure('Đọc PDF cần pdftotext (Poppler) hoặc pypdf trong môi trường Python hiện tại.') from error
        try:
            reader = PdfReader(source)
            if reader.is_encrypted:
                raise ImportFailure('Hãy dùng bản PDF đã mở khóa để nhập văn bản.')
            numbers = page_range(len(reader.pages), selection)
        except ImportFailure:
            raise
        except Exception as error:
            raise ImportFailure('Không đọc được cấu trúc PDF.') from error
        def extracted():
            for number in numbers:
                try:
                    yield number, reader.pages[number - 1].extract_text() or ''
                except Exception as error:
                    raise ImportFailure(f'Không đọc được văn bản trang {number}.') from error
        numbered = extracted()
    for number, text in numbered:
        if ocr and not text.strip():
            text = ocr_page(source, number, temp)
        yield number, text


def main():
    parser = argparse.ArgumentParser(description='Chuyển nội dung PDF/PPTX thành Markdown tiếng Việt theo từng trang để nhập vào Hub.')
    parser.add_argument('source', type=Path, help='Tệp .pdf hoặc .pptx, tối đa 48 MB')
    parser.add_argument('-o', '--output', type=Path, help='Tệp .md mới (mặc định cùng tên tệp nguồn)')
    parser.add_argument('--pages', type=selected_pages, metavar='ĐẦU-CUỐI', help='Khoảng trang liên tiếp, đánh số từ 1')
    parser.add_argument('--ocr', action='store_true', help='Đọc trang PDF thiếu lớp văn bản bằng Tesseract vie+eng')
    args = parser.parse_args()
    source = args.source.resolve()
    is_pdf = source.suffix.lower() == '.pdf'
    if not is_pdf and source.suffix.lower() != '.pptx':
        raise ImportFailure('Định dạng hỗ trợ là PDF và PPTX.')
    if args.ocr and not is_pdf:
        raise ImportFailure('--ocr chỉ dùng cho PDF.')
    if source.stat().st_size > 48_000_000:
        raise ImportFailure('Tệp nguồn vượt giới hạn 48 MB.')
    output = args.output or source.with_suffix('.md')
    if output.suffix.lower() not in ('.md', '.markdown'):
        raise ImportFailure('Tệp kết quả cần có đuôi .md hoặc .markdown.')
    if output.exists():
        raise ImportFailure(f'Tệp kết quả đã tồn tại. Hãy chọn tên mới bằng -o: {output}')
    sections = []
    total = 0
    with tempfile.TemporaryDirectory(prefix='trithuc-import-') as folder:
        pages = pdf_pages(source, args.pages, args.ocr, Path(folder)) if is_pdf else pptx_pages(source, args.pages)
        for number, text in pages:
            body = text.strip().replace('\x00', '')
            if not body:
                hint = ' Có thể thử --ocr.' if is_pdf and not args.ocr else ''
                print(f'Bỏ qua trang {number} vì chưa đọc được văn bản.{hint}', file=sys.stderr)
                continue
            # Preserve literal headings quoted in lecture material. Only the generated headers create sections in the Hub.
            body = re.sub(r'^(?=#{1,6}\s)', ' ', body, flags=re.MULTILINE)
            if len(body.encode('utf-16-le')) // 2 > 18_000:
                raise ImportFailure(f'Trang {number} vượt 18.000 ký tự. Hãy chia nhỏ nội dung nguồn.')
            label = 'Trang' if is_pdf else 'Trang chiếu'
            section = f'## {label} {number}\n\n{body}\n\n'
            total += len(section.encode('utf-8'))
            if total > 250_000:
                raise ImportFailure('Tệp Markdown vượt 250 KB. Hãy xuất từng phần bằng --pages.')
            sections.append(section)
    if not sections:
        raise ImportFailure('Không tìm thấy nội dung văn bản để nhập.')
    with output.open('x', encoding='utf-8', newline='\n') as stream:
        stream.writelines(sections)
    print(f'Đã tạo {output} với {len(sections)} mục.')


if __name__ == '__main__':
    try:
        main()
    except (ImportFailure, OSError, KeyError, ValueError, zipfile.BadZipFile, ET.ParseError) as error:
        print(f'Không thể nhập tài liệu. {error}', file=sys.stderr)
        sys.exit(1)
