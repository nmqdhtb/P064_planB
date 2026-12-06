#!/usr/bin/env python3
"""Generate the 12-slide TrueScholar Academic Hub product introduction PowerPoint deck."""

from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
SHOTS = ROOT / "screenshots"
OUT_PPTX = ROOT / "TrueScholar-Academic-Hub-Gioi-Thieu-San-Pham.pptx"

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)

# Tri Thuc Design Tokens
BG = RGBColor(0xFD, 0xFC, 0xF9)
PARCHMENT = RGBColor(0xF4, 0xF1, 0xE7)
SIDEBAR = RGBColor(0xF8, 0xF7, 0xF3)
PAPER = RGBColor(0xFF, 0xFE, 0xFA)
INK = RGBColor(0x29, 0x29, 0x24)
MUTED = RGBColor(0x64, 0x65, 0x5F)
LINE = RGBColor(0xE3, 0xE1, 0xD9)
LINE_STRONG = RGBColor(0xD4, 0xD0, 0xC4)
BORDER_PARCHMENT = RGBColor(0xDE, 0xD7, 0xC5)

WINE = RGBColor(0x76, 0x2F, 0x3F)
WINE_DARK = RGBColor(0x57, 0x2B, 0x32)
WINE_TINT = RGBColor(0xF1, 0xE5, 0xE7)
SAGE = RGBColor(0x3B, 0x58, 0x48)
SAGE_TINT = RGBColor(0xE3, 0xEA, 0xE0)
SAGE_SOFT = RGBColor(0xF2, 0xF4, 0xED)
GOLD = RGBColor(0x82, 0x62, 0x2F)
GOLD_TINT = RGBColor(0xF3, 0xEA, 0xD7)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

FONT_SERIF = "Noto Serif"
FONT_SANS = "Helvetica Neue"
FONT_MONO = "Menlo"


def set_bg(slide, color=BG):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, x, y, w, h, fill=PAPER, border=LINE, border_pt=1.0, radius=None):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if radius is not None else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, x, y, w, h)
    if radius is not None:
        shp.adjustments[0] = radius
    if fill is not None:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    else:
        shp.fill.background()
    if border is not None:
        shp.line.color.rgb = border
        shp.line.width = Pt(border_pt)
    else:
        shp.line.fill.background()
    return shp


def add_text(slide, x, y, w, h, text, size=14, font=FONT_SANS, color=INK, bold=False, italic=False,
             align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line_spacing=1.22):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Inches(0)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.italic = italic
    return tb


def add_rich_paragraphs(slide, x, y, w, h, lines, default_size=12.5, default_color=MUTED, line_spacing=1.22, space_after=4):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Inches(0)
    for i, item in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.line_spacing = line_spacing
        p.space_after = Pt(space_after)
        for seg in item:
            txt, bold, color, size, font = (
                seg[0],
                seg[1] if len(seg) > 1 else False,
                seg[2] if len(seg) > 2 else default_color,
                seg[3] if len(seg) > 3 else default_size,
                seg[4] if len(seg) > 4 else FONT_SANS,
            )
            r = p.add_run()
            r.text = txt
            r.font.name = font
            r.font.size = Pt(size)
            r.font.bold = bold
            r.font.color.rgb = color
    return tb


def add_picture_fit(slide, img_path, x, y, max_w, max_h, center_x=True, center_y=True):
    with Image.open(img_path) as im:
        iw, ih = im.size
    ratio = iw / ih
    box_ratio = max_w / max_h
    if ratio >= box_ratio:
        w = max_w
        h = w / ratio
    else:
        h = max_h
        w = h * ratio
    px = x + (max_w - w) / 2 if center_x else x
    py = y + (max_h - h) / 2 if center_y else y
    slide.shapes.add_picture(str(img_path), px, py, width=w, height=h)
    return px, py, w, h


def add_browser_frame(slide, img_path, url, x, y, w, max_h):
    with Image.open(img_path) as im:
        iw, ih = im.size
    bar_h = Inches(0.30)
    img_w = w - Inches(0.04)
    img_h = img_w * (ih / iw)
    if bar_h + img_h > max_h:
        img_h = max_h - bar_h - Inches(0.04)
        img_w = img_h * (iw / ih)
    frame_w = img_w + Inches(0.04)
    frame_h = bar_h + img_h + Inches(0.02)
    fx = x + (w - frame_w) / 2
    add_rect(slide, fx, y, frame_w, frame_h, fill=PAPER, border=LINE_STRONG, border_pt=1.0, radius=0.02)
    add_rect(slide, fx + Inches(0.01), y + Inches(0.01), frame_w - Inches(0.02), bar_h, fill=RGBColor(0xF3, 0xF1, 0xEA), border=None)
    # 3 browser dots
    for idx in range(3):
        dot = slide.shapes.add_shape(MSO_SHAPE.OVAL, fx + Inches(0.14 + idx * 0.14), y + Inches(0.11), Inches(0.085), Inches(0.085))
        dot.fill.solid()
        dot.fill.fore_color.rgb = RGBColor(0xD3, 0xCE, 0xC0)
        dot.line.fill.background()
    # URL badge
    add_rect(slide, fx + Inches(0.62), y + Inches(0.055), min(frame_w - Inches(0.76), Inches(4.5)), Inches(0.20),
             fill=WHITE, border=LINE, border_pt=0.75, radius=0.12)
    add_text(slide, fx + Inches(0.70), y + Inches(0.065), Inches(4.3), Inches(0.18), url,
             size=8.5, font=FONT_MONO, color=MUTED)
    slide.shapes.add_picture(str(img_path), fx + Inches(0.02), y + bar_h + Inches(0.01), width=img_w, height=img_h)
    return fx, y, frame_w, frame_h


def add_header(slide, eyebrow, title, subtitle=None, accent=WINE):
    add_rect(slide, Inches(0.55), Inches(0.46), Inches(0.26), Inches(0.028), fill=accent, border=None)
    add_text(slide, Inches(0.90), Inches(0.38), Inches(11.5), Inches(0.20), eyebrow,
             size=9.5, font=FONT_SANS, color=accent, bold=True)
    add_text(slide, Inches(0.55), Inches(0.64), Inches(12.2), Inches(0.48), title,
             size=26, font=FONT_SERIF, color=RGBColor(0x2F, 0x2A, 0x24), bold=False)
    if subtitle:
        add_text(slide, Inches(0.55), Inches(1.13), Inches(11.8), Inches(0.34), subtitle,
                 size=12, font=FONT_SANS, color=MUTED)


def add_footer(slide, page_num):
    add_rect(slide, Inches(0.55), Inches(7.02), Inches(12.23), Inches(0.012), fill=LINE, border=None)
    add_picture_fit(slide, ASSETS / "crest.png", Inches(0.55), Inches(7.10), Inches(0.18), Inches(0.22))
    add_rich_paragraphs(slide, Inches(0.80), Inches(7.11), Inches(6.0), Inches(0.24), [[
        ("TrueScholar", True, WINE_DARK, 10, FONT_SERIF),
        (" · Academic Hub", False, MUTED, 10, FONT_SANS),
    ]])
    add_text(slide, Inches(11.6), Inches(7.11), Inches(1.18), Inches(0.24), f"{page_num:02d} / 12",
             size=10, font=FONT_SANS, color=MUTED, bold=True, align=PP_ALIGN.RIGHT)


def add_badge(slide, x, y, w, text, bg, fg):
    add_rect(slide, x, y, w, Inches(0.27), fill=bg, border=None, radius=0.18)
    add_text(slide, x, y, w, Inches(0.27), text, size=9.5, font=FONT_SANS, color=fg,
             bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)


def build_deck():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1: COVER
    # =========================================================================
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, BG)
    add_rect(s1, Inches(0.35), Inches(0.30), Inches(12.63), Inches(6.90),
             fill=PARCHMENT, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.025)
    add_picture_fit(s1, ASSETS / "library-engraving-parchment.png",
                    Inches(7.05), Inches(0.60), Inches(5.75), Inches(5.60))

    add_picture_fit(s1, ASSETS / "crest.png", Inches(0.88), Inches(0.76), Inches(0.54), Inches(0.64))
    add_text(s1, Inches(1.56), Inches(0.78), Inches(4.5), Inches(0.36), "TrueScholar",
             size=26, font=FONT_SERIF, color=WINE_DARK, bold=True)
    add_text(s1, Inches(1.56), Inches(1.18), Inches(5.8), Inches(0.20),
             "ACADEMIC HUB · TRUNG TÂM HỖ TRỢ HỌC THUẬT", size=9, font=FONT_SANS, color=GOLD, bold=True)

    add_rect(s1, Inches(0.88), Inches(2.26), Inches(0.26), Inches(0.03), fill=WINE, border=None)
    add_text(s1, Inches(1.24), Inches(2.18), Inches(5.5), Inches(0.22),
             "GIỚI THIỆU SẢN PHẨM MVP", size=10, font=FONT_SANS, color=WINE, bold=True)
    add_text(s1, Inches(0.88), Inches(2.50), Inches(6.2), Inches(1.38),
             "Kho Tri Thức & Bộ Trợ Lý\nHọc Thuật AI",
             size=38, font=FONT_SERIF, color=RGBColor(0x2F, 0x2A, 0x24), line_spacing=1.14)
    add_text(s1, Inches(0.88), Inches(3.98), Inches(6.15), Inches(1.0),
             "Giải pháp hỗ trợ hỏi đáp chuyên sâu theo môn, định hướng ôn tập sư phạm và quản trị kho tài liệu chuẩn mực — gắn nguồn nguyên văn từng câu và bảo vệ liêm chính học thuật.",
             size=13.5, font=FONT_SANS, color=RGBColor(0x56, 0x54, 0x4C), line_spacing=1.35)

    pills = [
        ("3 Trợ lý & Auto-Router", WINE, Inches(2.38)),
        ("Trích dẫn nguyên văn từng câu", SAGE, Inches(2.72)),
        ("30/30 Eval đạt 100% (KPI ≥ 80%)", WINE, Inches(2.96)),
        ("Liêm chính & HITL Giảng viên", GOLD, Inches(2.68)),
    ]
    px = Inches(0.88)
    for label, dot_c, pw in pills:
        add_rect(s1, px, Inches(6.22), pw, Inches(0.42), fill=PAPER, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.14)
        dot = s1.shapes.add_shape(MSO_SHAPE.OVAL, px + Inches(0.14), Inches(6.37), Inches(0.10), Inches(0.10))
        dot.fill.solid()
        dot.fill.fore_color.rgb = dot_c
        dot.line.fill.background()
        add_text(s1, px + Inches(0.32), Inches(6.22), pw - Inches(0.38), Inches(0.42), label,
                 size=10.5, font=FONT_SANS, color=INK, bold=True, anchor=MSO_ANCHOR.MIDDLE)
        px += pw + Inches(0.14)

    # =========================================================================
    # SLIDE 2: PROBLEM & CONSTRAINTS
    # =========================================================================
    s2 = prs.slides.add_slide(blank)
    set_bg(s2)
    add_header(s2, "01 · THỰC TRẠNG & BÀI TOÁN",
               "Điểm nghẽn tại Trung tâm hỗ trợ học thuật",
               "Kho học liệu phong phú nhưng phân tán, đa phiên bản; công cụ AI phổ thông dễ bịa nguồn hoặc làm bài thay người học.")

    pains = [
        ("Kho tài liệu phân tán & đa phiên bản",
         "Giáo trình, slide bài giảng, đề cương và tài liệu tham khảo nằm rải rác; sinh viên và giảng viên mất nhiều thời gian tìm và đối chiếu đúng phiên bản hiệu lực.",
         GOLD_TINT, GOLD, "01"),
        ("Rủi ro bịa đặt (Hallucination) & thiếu căn cứ",
         "Chatbot thông thường trả lời theo kiến thức mở, không bám giáo trình chuẩn của môn học, dễ sai lệch thuật ngữ chuyên ngành hoặc gán nguồn không kiểm chứng.",
         WINE_TINT, WINE, "02"),
        ("Nguy cơ vi phạm liêm chính học thuật",
         "AI dễ trở thành công cụ giải hộ bài kiểm tra tính điểm thay vì dẫn dắt tư duy, thiếu cơ chế phân quyền theo môn và kiểm duyệt nội dung của giảng viên.",
         SAGE_TINT, SAGE, "03"),
    ]
    py = Inches(1.68)
    for title, desc, tbg, tfg, num in pains:
        add_rect(s2, Inches(0.55), py, Inches(7.10), Inches(1.60), fill=PAPER, border=LINE, border_pt=1.0, radius=0.04)
        add_rect(s2, Inches(0.76), py + Inches(0.22), Inches(0.48), Inches(0.48), fill=tbg, border=None, radius=0.18)
        add_text(s2, Inches(0.76), py + Inches(0.22), Inches(0.48), Inches(0.48), num,
                 size=14, font=FONT_SERIF, color=tfg, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        add_text(s2, Inches(1.42), py + Inches(0.20), Inches(6.00), Inches(0.32), title,
                 size=15, font=FONT_SERIF, color=INK, bold=True)
        add_text(s2, Inches(1.42), py + Inches(0.56), Inches(6.00), Inches(0.92), desc,
                 size=11.5, font=FONT_SANS, color=MUTED, line_spacing=1.32)
        py += Inches(1.74)

    add_rect(s2, Inches(7.88), Inches(1.68), Inches(4.90), Inches(5.08),
             fill=PARCHMENT, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.03)
    add_text(s2, Inches(8.16), Inches(1.90), Inches(1.65), Inches(0.65), "≥ 80%",
             size=38, font=FONT_SERIF, color=WINE, bold=False)
    add_text(s2, Inches(9.86), Inches(1.96), Inches(2.70), Inches(0.56),
             "Độ chính xác mục tiêu trên bộ câu hỏi kiểm chứng có nhãn",
             size=11.5, font=FONT_SANS, color=RGBColor(0x49, 0x46, 0x3E), bold=True, line_spacing=1.25)
    add_rect(s2, Inches(8.16), Inches(2.68), Inches(4.34), Inches(0.015), fill=BORDER_PARCHMENT, border=None)

    constraints = [
        ("Grounded 100%: ", "Mọi phát biểu bám sát kho tài liệu đã duyệt, có trích dẫn tới đúng mục & phiên bản."),
        ("Liêm chính học thuật: ", "Tự động từ chối giải hộ bài tính điểm, chuyển sang hướng dẫn tự học."),
        ("Phân quyền & HITL: ", "Giới hạn đọc theo vai trò/học phần; giảng viên thẩm định trước khi công bố."),
        ("Kiểm soát chi phí & độ trễ: ", "Truy xuất cục bộ nhanh, bộ nhớ đệm thông minh theo phiên bản kho."),
    ]
    add_rich_paragraphs(
        s2, Inches(8.16), Inches(2.86), Inches(4.34), Inches(3.1),
        [[("✓  ", True, SAGE, 11.5, FONT_SANS), (k, True, INK, 11.5, FONT_SANS), (v, False, MUTED, 11.5, FONT_SANS)]
         for k, v in constraints],
        line_spacing=1.30, space_after=10
    )
    add_rect(s2, Inches(8.16), Inches(6.08), Inches(4.34), Inches(0.015), fill=BORDER_PARCHMENT, border=None)
    add_rich_paragraphs(s2, Inches(8.16), Inches(6.20), Inches(4.34), Inches(0.44), [[
        ("Kho mẫu MVP: ", False, MUTED, 10.5, FONT_SANS),
        ("12 tài liệu đã duyệt", True, INK, 10.5, FONT_SANS),
        (" cho SV (6 học phần) + bản ghi phân quyền & chờ duyệt.", False, MUTED, 10.5, FONT_SANS),
    ]])
    add_footer(s2, 2)

    # =========================================================================
    # SLIDE 3: 3-PILLAR ECOSYSTEM & ROUTER
    # =========================================================================
    s3 = prs.slides.add_slide(blank)
    set_bg(s3)
    add_header(s3, "02 · GIẢI PHÁP KIẾN TRÚC SẢN PHẨM",
               "Hệ sinh thái 3 Trợ lý chuyên biệt & Bộ định tuyến thông minh",
               "Thiết kế đồng nhất một không gian học thuật: mỗi nhu cầu học tập đi đúng luồng xử lý và chuẩn mực sư phạm riêng.")

    pillars = [
        ("Trợ lý Học thuật", WINE, WINE_TINT, "Luồng #academic · Accent Rượu vang",
         "Hỏi đáp chuyên sâu theo môn học với bằng chứng đối chiếu nguyên văn từng phát biểu.",
         [
             "Tổng hợp đa nguồn cho câu hỏi so sánh, phân biệt khái niệm",
             "Gắn thẻ tham chiếu [1], [2] bấm để nhảy tới đúng mục gốc",
             "Báo “Chưa đủ nguồn” thay vì suy đoán khi kho thiếu căn cứ",
         ]),
        ("Trợ lý Học tập", SAGE, SAGE_TINT, "Luồng #learning · Accent Xanh xô thơm",
         "Giải thích khái niệm trực quan, lập lộ trình ôn tập theo bước kèm câu hỏi tự kiểm tra.",
         [
             "Sinh lộ trình ôn tập 3 bước có mục tiêu rõ ràng theo tài liệu",
             "Đính kèm bài tập Tự kiểm tra do giảng viên biên soạn",
             "Hỗ trợ hỏi tiếp nối ngữ cảnh (“Cho ví dụ cụ thể hơn”)",
         ]),
        ("Trung tâm Tri thức", GOLD, GOLD_TINT, "Luồng #library · Accent Vàng đồng",
         "Kho lưu trữ học liệu đã phê duyệt: tìm kiếm, lọc đa chiều, đọc cấu trúc & lưu cá nhân.",
         [
             "Tìm kiếm kết hợp BM25, từ đồng nghĩa Việt–Anh và metadata",
             "Lọc theo Lĩnh vực, Loại tài liệu, Môn học được cấp quyền",
             "Trình đọc có mục lục neo, số phiên bản & đánh dấu lưu",
         ]),
    ]
    cx = Inches(0.55)
    cw = Inches(3.94)
    for title, acc, tint, tag, lead, bullets in pillars:
        add_rect(s3, cx, Inches(1.66), cw, Inches(4.06), fill=PAPER, border=LINE, border_pt=1.0, radius=0.03)
        add_rect(s3, cx + Inches(0.02), Inches(1.66), cw - Inches(0.04), Inches(0.06), fill=acc, border=None)
        add_rect(s3, cx + Inches(0.24), Inches(1.88), Inches(0.44), Inches(0.44), fill=tint, border=None, radius=0.20)
        add_text(s3, cx + Inches(0.24), Inches(1.88), Inches(0.44), Inches(0.44), title[0],
                 size=16, font=FONT_SERIF, color=acc, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        add_text(s3, cx + Inches(0.24), Inches(2.44), cw - Inches(0.48), Inches(0.36), title,
                 size=18.5, font=FONT_SERIF, color=INK, bold=True)
        add_text(s3, cx + Inches(0.24), Inches(2.84), cw - Inches(0.48), Inches(0.56), lead,
                 size=11.2, font=FONT_SANS, color=MUTED, line_spacing=1.28)
        add_rect(s3, cx + Inches(0.24), Inches(3.48), cw - Inches(0.48), Inches(0.012), fill=LINE, border=None)
        add_rich_paragraphs(
            s3, cx + Inches(0.24), Inches(3.62), cw - Inches(0.48), Inches(1.55),
            [[("•  ", True, acc, 11, FONT_SANS), (b, False, INK, 11, FONT_SANS)] for b in bullets],
            line_spacing=1.28, space_after=6
        )
        add_text(s3, cx + Inches(0.24), Inches(5.32), cw - Inches(0.48), Inches(0.26), tag,
                 size=10, font=FONT_SANS, color=acc, bold=True)
        cx += cw + Inches(0.205)

    # Bottom Router Banner
    add_rect(s3, Inches(0.55), Inches(5.90), Inches(12.23), Inches(0.92), fill=SIDEBAR, border=LINE, border_pt=1.0, radius=0.04)
    banner_items = [
        ("Auto-Router", WINE_TINT, WINE, "Tự chọn trợ lý thông minh", "Phân loại ý định giữa hỏi đáp, ôn tập hay tìm kho."),
        ("Guardrail", SAGE_TINT, SAGE, "Kiểm soát liêm chính tức thì", "Chặn yêu cầu giải hộ bài thi trước khi gọi mô hình."),
        ("RBAC 2 vai trò", GOLD_TINT, GOLD, "Sinh viên & Giảng viên", "Tài liệu chờ duyệt hoặc nội bộ GV được lọc tuyệt đối."),
    ]
    bx = Inches(0.75)
    for btxt, bbg, bfg, btitle, bsub in banner_items:
        add_badge(s3, bx, Inches(6.18), Inches(1.12), btxt, bbg, bfg)
        add_text(s3, bx + Inches(1.24), Inches(6.04), Inches(2.65), Inches(0.24), btitle,
                 size=11, font=FONT_SANS, color=INK, bold=True)
        add_text(s3, bx + Inches(1.24), Inches(6.30), Inches(2.65), Inches(0.42), bsub,
                 size=10, font=FONT_SANS, color=MUTED, line_spacing=1.24)
        bx += Inches(4.02)
    add_footer(s3, 3)

    # =========================================================================
    # SLIDE 4: LIVE DEMO - OVERVIEW
    # =========================================================================
    s4 = prs.slides.add_slide(blank)
    set_bg(s4)
    add_header(s4, "03 · TRẢI NGHIỆM THỰC TẾ TRÊN GIAO DIỆN LOCAL",
               "Không gian học thuật: Tập trung đọc sâu & tra cứu nhanh")

    add_browser_frame(s4, SHOTS / "01-overview.png", "http://127.0.0.1:3000/#overview",
                      Inches(0.55), Inches(1.38), Inches(7.70), Inches(5.20))

    annos4 = [
        (WINE, "Thẩm mỹ học thuật chuẩn thư viện",
         "Nền giấy ngà ấm #fdfcf9, khung giấy da #f4f1e7, chữ serif Georgia cho tiêu đề và minh họa khắc đồng sách mở – địa cầu giúp người học tập trung cao."),
        (SAGE, "Điều hướng một chạm tới 3 công cụ",
         "Thanh tìm kiếm trung tâm cùng 3 thẻ màu phân biệt rõ Trợ lý học thuật, Trợ lý học tập và Trung tâm tri thức, kèm gợi ý chủ đề nhanh."),
        (GOLD, "Kệ tài liệu nổi bật & thư viện cá nhân",
         "Lọc theo Giáo trình, Bài giảng, Tham khảo, Đề cương; đánh dấu lưu tài liệu và xem lại lịch sử hội thoại theo từng phiên."),
    ]
    ay = Inches(1.50)
    for acc, atitle, adesc in annos4:
        add_rect(s4, Inches(8.52), ay, Inches(4.26), Inches(1.48), fill=PAPER, border=LINE, border_pt=1.0, radius=0.04)
        add_rect(s4, Inches(8.52), ay + Inches(0.06), Inches(0.055), Inches(1.36), fill=acc, border=None)
        add_text(s4, Inches(8.74), ay + Inches(0.16), Inches(3.88), Inches(0.30), atitle,
                 size=13.5, font=FONT_SERIF, color=INK, bold=True)
        add_text(s4, Inches(8.74), ay + Inches(0.50), Inches(3.88), Inches(0.86), adesc,
                 size=11, font=FONT_SANS, color=MUTED, line_spacing=1.30)
        ay += Inches(1.62)
    add_text(s4, Inches(8.52), Inches(6.40), Inches(4.26), Inches(0.28),
             "* Ảnh chụp trực tiếp từ bản chạy local tại 127.0.0.1:3000",
             size=10, font=FONT_SANS, color=MUTED, italic=True)
    add_footer(s4, 4)

    # =========================================================================
    # SLIDE 5: ACADEMIC ASSISTANT & CITATION VERIFICATION
    # =========================================================================
    s5 = prs.slides.add_slide(blank)
    set_bg(s5)
    add_header(s5, "04 · TRỢ LÝ HỌC THUẬT & KIỂM CHỨNG NGUYÊN VĂN",
               "Trả lời có trích dẫn từng câu, kiểm chứng ở phía máy chủ")

    add_browser_frame(s5, SHOTS / "02-academic.png", "http://127.0.0.1:3000/#academic",
                      Inches(0.55), Inches(1.40), Inches(7.25), Inches(5.15))

    steps5 = [
        ("1", "Lọc quyền truy cập trước khi xếp hạng",
         "Chỉ lập chỉ mục các tài liệu trạng thái Đã duyệt và nằm trong phạm vi vai trò, môn học người dùng được phép xem."),
        ("2", "Truy xuất lai BM25 + Đồng nghĩa Việt–Anh",
         "Kết hợp tần suất từ khóa BM25, trọng số tiêu đề, 40+ nhóm khái niệm song ngữ và tách vế cho câu hỏi so sánh."),
        ("3", "Gemini Structured JSON / Extractive Fallback",
         "Khi có GEMINI_API_KEY, mô hình diễn giải bằng JSON schema; khi chưa có khóa hoặc lỗi, hệ thống trích nguyên văn tức thì."),
        ("4", "Kiểm chứng khớp nguyên văn phía máy chủ",
         "Mọi evidence.quote được kiểm tra có xuất hiện nguyên văn trong nguồn trước khi máy chủ gắn [1], tài liệu, mục và phiên bản."),
    ]
    sy = Inches(1.40)
    for num, stitle, sdesc in steps5:
        add_rect(s5, Inches(8.05), sy, Inches(4.73), Inches(1.18), fill=PAPER, border=LINE, border_pt=1.0, radius=0.04)
        add_rect(s5, Inches(8.22), sy + Inches(0.16), Inches(0.36), Inches(0.36), fill=WINE_TINT, border=None, radius=0.16)
        add_text(s5, Inches(8.22), sy + Inches(0.16), Inches(0.36), Inches(0.36), num,
                 size=12, font=FONT_SERIF, color=WINE, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        add_text(s5, Inches(8.70), sy + Inches(0.14), Inches(3.92), Inches(0.26), stitle,
                 size=12, font=FONT_SANS, color=INK, bold=True)
        add_text(s5, Inches(8.70), sy + Inches(0.42), Inches(3.92), Inches(0.68), sdesc,
                 size=10.4, font=FONT_SANS, color=MUTED, line_spacing=1.26)
        sy += Inches(1.30)
    add_footer(s5, 5)

    # =========================================================================
    # SLIDE 6: LEARNING ASSISTANT & INTEGRITY
    # =========================================================================
    s6 = prs.slides.add_slide(blank)
    set_bg(s6)
    add_header(s6, "05 · TRỢ LÝ HỌC TẬP & LIÊM CHÍNH HỌC THUẬT",
               "Định hướng lộ trình ôn tập — Kiên quyết không làm bài thay",
               accent=SAGE)

    cols6 = [
        (Inches(0.55), "Trợ lý Học tập · #learning", SAGE_TINT, SAGE, "Lộ trình 3 bước + Tự kiểm tra",
         SHOTS / "03-learning.png", "/#learning · Lộ trình đại số tuyến tính",
         "Mỗi bước ôn tập dẫn trực tiếp về từng mục đọc chuẩn và nhiệm vụ Tự kiểm tra do tác giả biên soạn, giúp sinh viên tự diễn đạt lại kiến thức."),
        (Inches(6.78), "Guardrail Liêm chính", WINE_TINT, WINE, "Chặn trước khi gọi LLM",
         SHOTS / "04-integrity.png", "/#academic · Chặn yêu cầu giải hộ",
         "Khi phát hiện yêu cầu “Làm hộ bài kiểm tra tính điểm” hoặc xin đáp án đề thi, hệ thống chuyển ngay sang trạng thái Hướng dẫn tự học."),
    ]
    for cx, btxt, bbg, bfg, rtxt, imgp, url, note in cols6:
        add_rect(s6, cx, Inches(1.36), Inches(5.98), Inches(5.46), fill=PAPER, border=LINE, border_pt=1.0, radius=0.03)
        add_badge(s6, cx + Inches(0.20), Inches(1.52), Inches(2.05), btxt, bbg, bfg)
        add_text(s6, cx + Inches(2.40), Inches(1.54), Inches(3.38), Inches(0.24), rtxt,
                 size=10.5, font=FONT_SANS, color=MUTED, align=PP_ALIGN.RIGHT)
        add_browser_frame(s6, imgp, url, cx + Inches(0.25), Inches(1.90), Inches(5.48), Inches(4.15))
        add_text(s6, cx + Inches(0.22), Inches(6.14), Inches(5.54), Inches(0.58), note,
                 size=10.5, font=FONT_SANS, color=MUTED, line_spacing=1.26)
    add_footer(s6, 6)

    # =========================================================================
    # SLIDE 7: KNOWLEDGE HUB & INGESTION
    # =========================================================================
    s7 = prs.slides.add_slide(blank)
    set_bg(s7)
    add_header(s7, "06 · TRUNG TÂM TRI THỨC & PIPELINE NHẬP LIỆU",
               "Chuẩn hóa kho học liệu đa định dạng & đọc đối chiếu theo mục",
               accent=GOLD)

    add_browser_frame(s7, SHOTS / "05-library.png", "http://127.0.0.1:3000/#library",
                      Inches(0.55), Inches(1.40), Inches(7.25), Inches(5.15))

    # 3 subject mini cards
    subjects = [
        (ASSETS / "ai.jpg", "KHOA HỌC MÁY TÍNH", RGBColor(0x4A, 0x64, 0x71)),
        (ASSETS / "math.jpg", "TOÁN HỌC", RGBColor(0x52, 0x66, 0x4B)),
        (ASSETS / "economics.jpg", "KINH TẾ HỌC", RGBColor(0x89, 0x66, 0x3F)),
    ]
    sx = Inches(8.05)
    for simg, slabel, scolor in subjects:
        add_rect(s7, sx, Inches(1.40), Inches(1.48), Inches(1.16), fill=PAPER, border=LINE, border_pt=1.0, radius=0.05)
        add_picture_fit(s7, simg, sx + Inches(0.02), Inches(1.42), Inches(1.44), Inches(0.84))
        add_text(s7, sx + Inches(0.06), Inches(2.29), Inches(1.36), Inches(0.24), slabel,
                 size=7.6, font=FONT_SANS, color=scolor, bold=True, align=PP_ALIGN.CENTER)
        sx += Inches(1.62)

    annos7 = [
        (GOLD, "Tìm kiếm lai & Trình đọc theo mục",
         "Mỗi tài liệu chia theo mục có ID định danh, mục lục cố định (sticky TOC), số phiên bản và hộp Tự kiểm tra để trích dẫn nhảy đúng vị trí."),
        (SAGE, "Pipeline nhập PDF / Slide PPTX / OCR",
         "Công cụ scripts/import-material.py chuyển từng slide PPTX hoặc trang PDF (Poppler/pypdf) thành mục Markdown giữ nguyên số trang."),
        (WINE, "OCR song ngữ Việt – Anh cho bản quét",
         "Tùy chọn --ocr dùng Tesseract vie+eng, hỗ trợ tách trang --pages (tối đa 48 mục / 250 KB mỗi tệp) để giảng viên rà soát trước khi duyệt."),
    ]
    ay = Inches(2.74)
    for acc, atitle, adesc in annos7:
        add_rect(s7, Inches(8.05), ay, Inches(4.73), Inches(1.24), fill=PAPER, border=LINE, border_pt=1.0, radius=0.04)
        add_rect(s7, Inches(8.05), ay + Inches(0.06), Inches(0.055), Inches(1.12), fill=acc, border=None)
        add_text(s7, Inches(8.25), ay + Inches(0.14), Inches(4.38), Inches(0.28), atitle,
                 size=12.5, font=FONT_SERIF, color=INK, bold=True)
        add_text(s7, Inches(8.25), ay + Inches(0.45), Inches(4.38), Inches(0.70), adesc,
                 size=10.4, font=FONT_SANS, color=MUTED, line_spacing=1.26)
        ay += Inches(1.36)
    add_footer(s7, 7)

    # =========================================================================
    # SLIDE 8: TEACHER MANAGEMENT, RBAC & HITL
    # =========================================================================
    s8 = prs.slides.add_slide(blank)
    set_bg(s8)
    add_header(s8, "07 · QUẢN TRỊ GIẢNG VIÊN, PHÂN QUYỀN & HITL",
               "Kiểm duyệt nội dung chặt chẽ & phân quyền 3 cấp độ")

    add_browser_frame(s8, SHOTS / "06-management-eval.png", "http://127.0.0.1:3000/#management",
                      Inches(0.55), Inches(1.38), Inches(6.60), Inches(5.45))

    annos8 = [
        (WINE, "Quy trình Human-in-the-Loop (HITL)",
         "Tài liệu nhập mới hoặc bản chỉnh sửa đi vào hàng đợi Chờ duyệt. Giảng viên đọc từng mục, ghi nhận xét rồi phê duyệt hoặc từ chối."),
        (GOLD, "Quản lý phiên bản an toàn",
         "Tạo phiên bản mới từ tài liệu đã duyệt không làm gián đoạn bản hiện hành đang phục vụ sinh viên cho tới khi bản mới được phê duyệt."),
        (SAGE, "Phân quyền truy cập 3 cấp",
         "Công khai (mọi người học) · Theo môn học (chỉ SV ghi danh, ví dụ EX201 bị ẩn với SV ngoài môn) · Chỉ giảng viên (rubric phản hồi nội bộ)."),
    ]
    ay = Inches(1.52)
    for acc, atitle, adesc in annos8:
        add_rect(s8, Inches(7.48), ay, Inches(5.30), Inches(1.56), fill=PAPER, border=LINE, border_pt=1.0, radius=0.04)
        add_rect(s8, Inches(7.48), ay + Inches(0.06), Inches(0.055), Inches(1.44), fill=acc, border=None)
        add_text(s8, Inches(7.72), ay + Inches(0.18), Inches(4.88), Inches(0.32), atitle,
                 size=14, font=FONT_SERIF, color=INK, bold=True)
        add_text(s8, Inches(7.72), ay + Inches(0.56), Inches(4.88), Inches(0.86), adesc,
                 size=11.3, font=FONT_SANS, color=MUTED, line_spacing=1.30)
        ay += Inches(1.74)
    add_footer(s8, 8)

    # =========================================================================
    # SLIDE 9: TECHNICAL ARCHITECTURE
    # =========================================================================
    s9 = prs.slides.add_slide(blank)
    set_bg(s9)
    add_header(s9, "08 · KIẾN TRÚC KỸ THUẬT & TỐI ƯU VẬN HÀNH",
               "Kiến trúc 4 lớp tinh gọn, đa nền tảng & tối ưu chi phí",
               "Dùng chuẩn Web Fetch API xuyên suốt để chạy đồng nhất trên máy cục bộ (Node.js + SQLite), Docker và Cloudflare Workers + D1.")

    arch_cols = [
        ("LỚP 1 · GIAO DIỆN", "Web App SPA", WINE, [
            ("HTML / CSS / ES Modules", "Không phụ thuộc framework nặng, tải nhanh, hỗ trợ desktop & mobile."),
            ("3 Giao diện trợ lý + Hub", "Tổng quan, Academic Chat, Learning Chat, Knowledge Hub, Reader & CMS."),
            ("Deep-link Trích dẫn", "Mỗi tham chiếu [n] mở đúng documentId, sectionId và version."),
        ]),
        ("LỚP 2 · ĐIỀU PHỐI & BẢO VỆ", "Router & Guardrails", SAGE, [
            ("Auto-Router thông minh", "Phân luồng tự động câu hỏi về Academic, Learning (lộ trình) hoặc Hub."),
            ("Guardrail Liêm chính", "Bộ lọc biểu thức nhận diện yêu cầu làm hộ/xin đáp án để từ chối tức thì."),
            ("Pre-filter RBAC", "Chặn rò rỉ dữ liệu từ tầng truy xuất theo vai trò & danh sách học phần."),
        ]),
        ("LỚP 3 · TRUY XUẤT & TỔNG HỢP", "Hybrid RAG & LLM", GOLD, [
            ("Hybrid Lexical + Concepts", "BM25 + chuẩn hóa tiếng Việt + 40+ cụm đồng nghĩa Việt–Anh + tách vế."),
            ("Gemini 3.5 Flash-Lite", "Đầu ra JSON Schema có claims & evidence.quote; fallback trích xuất cục bộ."),
            ("Server Verbatim Verifier", "Xác thực trích đoạn tồn tại nguyên văn trong nguồn trước khi trả về UI."),
        ]),
        ("LỚP 4 · LƯU TRỮ & HIỆU NĂNG", "Runtime & Cache", WINE, [
            ("SQLite / Cloudflare D1", "Lưu phiên người dùng, tài liệu nhập mới, hội thoại và tài liệu đã lưu."),
            ("LRU Cache 128 mục", "Khóa cache gồm user, quyền đọc, môn, câu hỏi và phiên bản kho."),
            ("Docker & Serverless", "Đóng gói Dockerfile cổng 3000 hoặc build Worker dist/server/index.js."),
        ]),
    ]
    ax = Inches(0.55)
    aw = Inches(2.92)
    for layer, title, acc, boxes in arch_cols:
        add_rect(s9, ax, Inches(1.62), aw, Inches(4.42), fill=PAPER, border=LINE, border_pt=1.0, radius=0.03)
        add_text(s9, ax + Inches(0.18), Inches(1.76), aw - Inches(0.36), Inches(0.20), layer,
                 size=8.5, font=FONT_SANS, color=acc, bold=True)
        add_text(s9, ax + Inches(0.18), Inches(1.98), aw - Inches(0.36), Inches(0.32), title,
                 size=15, font=FONT_SERIF, color=INK, bold=True)
        add_rect(s9, ax + Inches(0.18), Inches(2.36), aw - Inches(0.36), Inches(0.012), fill=LINE, border=None)
        by = Inches(2.48)
        for btitle, bdesc in boxes:
            add_rect(s9, ax + Inches(0.16), by, aw - Inches(0.32), Inches(1.06), fill=SIDEBAR, border=LINE, border_pt=0.75, radius=0.04)
            add_text(s9, ax + Inches(0.26), by + Inches(0.10), aw - Inches(0.52), Inches(0.24), btitle,
                     size=10.8, font=FONT_SANS, color=INK, bold=True)
            add_text(s9, ax + Inches(0.26), by + Inches(0.36), aw - Inches(0.52), Inches(0.62), bdesc,
                     size=9.6, font=FONT_SANS, color=MUTED, line_spacing=1.24)
            by += Inches(1.16)
        ax += aw + Inches(0.183)

    add_rect(s9, Inches(0.55), Inches(6.20), Inches(12.23), Inches(0.58), fill=PARCHMENT, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.05)
    add_rich_paragraphs(s9, Inches(0.78), Inches(6.36), Inches(9.0), Inches(0.28), [[
        ("Pipeline nhập liệu ngoại tuyến: ", True, INK, 11, FONT_SANS),
        ("scripts/import-material.py ", True, WINE_DARK, 10.5, FONT_MONO),
        ("hỗ trợ PPTX, PDF văn bản (Poppler/pypdf) và PDF quét OCR (vie+eng).", False, MUTED, 11, FONT_SANS),
    ]])
    add_badge(s9, Inches(9.95), Inches(6.35), Inches(2.60), "Zero npm runtime deps", SAGE_TINT, SAGE)
    add_footer(s9, 9)

    # =========================================================================
    # SLIDE 10: QUANTITATIVE EVALUATION & KPI
    # =========================================================================
    s10 = prs.slides.add_slide(blank)
    set_bg(s10)
    add_header(s10, "09 · KIỂM CHỨNG ĐỊNH LƯỢNG & ĐẠT CHUẨN KPI",
               "Kết quả đánh giá trên bộ 30 câu hỏi học thuật có nhãn")

    kpis = [
        ("100%", WINE, PARCHMENT, BORDER_PARCHMENT, "30 / 30 câu đạt chuẩn",
         "Vượt mục tiêu KPI đề ra (≥ 80%) ở chế độ trích xuất trên bộ benchmark nội bộ."),
        ("20ms", SAGE, PAPER, LINE, "Độ trễ chấm toàn bộ 30 câu",
         "Chỉ mục trong bộ nhớ phản hồi tức thì, chạy trực tiếp trong bảng quản trị giảng viên."),
        ("8/8", GOLD, PAPER, LINE, "Kiểm tra hành vi & tích hợp",
         "Bao phủ phân quyền, liêm chính, ngoài kho, gợi ý ôn tập, tìm kiếm và tài liệu mới nhập."),
    ]
    kx = Inches(0.55)
    kw = Inches(3.94)
    for kval, kc, kbg, kbd, ktitle, kdesc in kpis:
        add_rect(s10, kx, Inches(1.38), kw, Inches(1.18), fill=kbg, border=kbd, border_pt=1.0, radius=0.04)
        add_text(s10, kx + Inches(0.20), Inches(1.56), Inches(1.30), Inches(0.75), kval,
                 size=33, font=FONT_SERIF, color=kc, bold=False, anchor=MSO_ANCHOR.MIDDLE)
        add_text(s10, kx + Inches(1.54), Inches(1.52), kw - Inches(1.70), Inches(0.26), ktitle,
                 size=11.8, font=FONT_SANS, color=INK, bold=True)
        add_text(s10, kx + Inches(1.54), Inches(1.80), kw - Inches(1.70), Inches(0.64), kdesc,
                 size=10, font=FONT_SANS, color=MUTED, line_spacing=1.24)
        kx += kw + Inches(0.205)

    add_browser_frame(s10, SHOTS / "06b-quality-panel.png", "/#management · Bảng kiểm tra chất lượng",
                      Inches(0.55), Inches(2.78), Inches(7.20), Inches(4.02))

    # Rubric table on right
    rubric_rows = [
        ("Tiêu chí chấm", "Yêu cầu đạt chuẩn"),
        ("1. Đúng mục nguồn", "Trích dẫn trỏ đúng sectionId đã gắn nhãn trong kho tài liệu cho phép."),
        ("2. Đủ khái niệm nhãn", "Nội dung câu trả lời chứa đầy đủ các nhóm từ khóa học thuật bắt buộc."),
        ("3. Khớp nguyên văn", "Mọi phát biểu trong items phải được trích từ quote hợp lệ của nguồn."),
        ("4. Đúng phiên bản kho", "Đối chiếu chính xác documentId và version đang hiệu lực với sinh viên."),
    ]
    tbl_shape = s10.shapes.add_table(len(rubric_rows), 2, Inches(8.02), Inches(2.82), Inches(4.76), Inches(3.86))
    tbl = tbl_shape.table
    tbl.columns[0].width = Inches(1.76)
    tbl.columns[1].width = Inches(3.00)
    for r_idx, (c0, c1) in enumerate(rubric_rows):
        is_hdr = r_idx == 0
        for c_idx, val in enumerate((c0, c1)):
            cell = tbl.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = RGBColor(0xF5, 0xF2, 0xE9) if is_hdr else PAPER
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.line_spacing = 1.2
            run = p.add_run()
            run.text = val
            run.font.name = FONT_SANS
            run.font.size = Pt(10 if is_hdr else 10.5)
            run.font.bold = is_hdr or c_idx == 0
            run.font.color.rgb = RGBColor(0x47, 0x43, 0x3B) if is_hdr else (INK if c_idx == 0 else MUTED)
    add_footer(s10, 10)

    # =========================================================================
    # SLIDE 11: ROADMAP COMPARISON
    # =========================================================================
    s11 = prs.slides.add_slide(blank)
    set_bg(s11)
    add_header(s11, "10 · ĐỐI CHIẾU YÊU CẦU ĐỀ TÀI & LỘ TRÌNH MỞ RỘNG",
               "Từ MVP đã kiểm chứng tới hệ thống quy mô toàn trường",
               "Đáp ứng trọn vẹn khối yêu cầu cơ bản và sẵn sàng nâng cấp các mô-đun RAG, LangGraph, RAGAS và chuẩn học thuật quốc tế.")

    road_rows = [
        ("Hạng mục", "MVP hiện tại (Đã chạy & kiểm chứng)", "Lộ trình nâng cao (Production Scale)"),
        ("3 Trợ lý & Điều phối",
         "Đủ 3 chế độ (Academic, Learning, Hub) + Auto-Router theo ý định & ngữ cảnh nối tiếp.",
         "Đa tác tử LangGraph kết hợp bộ theo dõi trạng thái năng lực người học xác định."),
        ("Truy xuất & Kho dữ liệu",
         "BM25 + nhóm đồng nghĩa Việt–Anh + tách chủ đề kép trên 12 tài liệu / 6 học phần + OCR.",
         "Hybrid Search pgvector / Qdrant + Cross-Encoder Reranker + Semantic Dedup cho hàng vạn trang."),
        ("Đánh giá & Benchmark",
         "30 câu hỏi tiếng Việt có nhãn đạt 100%; kiểm tra trực tiếp từ UI Giảng viên.",
         "Pipeline RAGAS (Faithfulness, Answer Relevancy, Context Precision) + EdNet, ASSISTments, OULAD."),
        ("Bảo mật, HITL & Tích hợp",
         "2 vai trò (SV/GV), phân quyền 3 cấp, hàng đợi duyệt HITL, Guardrail liêm chính.",
         "Tích hợp SSO trường học, chuẩn LMS LTI 1.3 và ánh xạ khung kỹ năng ESCO / O*NET."),
        ("Hạ tầng & Chi phí",
         "Web Fetch API + SQLite / D1 + Docker + LRU Cache 128 mục theo phiên bản kho.",
         "FastAPI / Next.js tách dịch vụ, Redis Semantic Cache, giám sát token & độ trễ thời gian thực."),
    ]
    rt_shape = s11.shapes.add_table(len(road_rows), 3, Inches(0.55), Inches(1.62), Inches(12.23), Inches(5.16))
    rt = rt_shape.table
    rt.columns[0].width = Inches(2.55)
    rt.columns[1].width = Inches(4.84)
    rt.columns[2].width = Inches(4.84)
    for r_idx, row_vals in enumerate(road_rows):
        is_hdr = r_idx == 0
        for c_idx, val in enumerate(row_vals):
            cell = rt.cell(r_idx, c_idx)
            cell.fill.solid()
            if is_hdr:
                cell.fill.fore_color.rgb = PARCHMENT
            elif c_idx == 1:
                cell.fill.fore_color.rgb = RGBColor(0xFB, 0xFC, 0xF9)
            else:
                cell.fill.fore_color.rgb = PAPER
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.line_spacing = 1.24
            run = p.add_run()
            run.text = val
            run.font.name = FONT_SERIF if is_hdr else FONT_SANS
            run.font.size = Pt(12 if is_hdr else 11)
            run.font.bold = is_hdr or c_idx == 0
            if is_hdr:
                run.font.color.rgb = RGBColor(0x37, 0x33, 0x2C)
            elif c_idx == 0:
                run.font.color.rgb = INK
            elif c_idx == 1:
                run.font.color.rgb = RGBColor(0x35, 0x47, 0x3B)
            else:
                run.font.color.rgb = RGBColor(0x53, 0x4C, 0x40)
    add_footer(s11, 11)

    # =========================================================================
    # SLIDE 12: CLOSING
    # =========================================================================
    s12 = prs.slides.add_slide(blank)
    set_bg(s12, BG)
    add_rect(s12, Inches(0.35), Inches(0.30), Inches(12.63), Inches(6.90),
             fill=PARCHMENT, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.025)
    add_picture_fit(s12, ASSETS / "library-engraving-parchment.png",
                    Inches(8.15), Inches(0.60), Inches(4.65), Inches(5.10))

    add_picture_fit(s12, ASSETS / "crest.png", Inches(0.88), Inches(0.76), Inches(0.54), Inches(0.64))
    add_text(s12, Inches(1.56), Inches(0.78), Inches(4.5), Inches(0.36), "TrueScholar",
             size=26, font=FONT_SERIF, color=WINE_DARK, bold=True)
    add_text(s12, Inches(1.56), Inches(1.18), Inches(5.8), Inches(0.20),
             "ACADEMIC HUB · SẴN SÀNG TRẢI NGHIỆM", size=9, font=FONT_SANS, color=GOLD, bold=True)

    add_rect(s12, Inches(0.88), Inches(1.88), Inches(0.26), Inches(0.03), fill=WINE, border=None)
    add_text(s12, Inches(1.24), Inches(1.80), Inches(5.5), Inches(0.22),
             "TỔNG KẾT & DEMO TRỰC TIẾP", size=10, font=FONT_SANS, color=WINE, bold=True)
    add_text(s12, Inches(0.88), Inches(2.12), Inches(7.1), Inches(1.06),
             "Chuẩn mực sư phạm —\nChính xác từng trích dẫn",
             size=34, font=FONT_SERIF, color=RGBColor(0x2F, 0x2A, 0x24), line_spacing=1.14)
    add_text(s12, Inches(0.88), Inches(3.26), Inches(6.6), Inches(0.56),
             "TrueScholar Academic Hub đưa kho tài liệu phân tán của Trung tâm hỗ trợ học thuật thành một không gian hỏi đáp và tự học tin cậy.",
             size=13, font=FONT_SANS, color=RGBColor(0x56, 0x54, 0x4C), line_spacing=1.30)

    closing_cards = [
        ("Grounded 100%", WINE, "Đạt 30/30 câu đánh giá có nhãn, đối chiếu trích đoạn nguyên văn trước khi hiển thị."),
        ("Bảo vệ Liêm chính", SAGE, "Không giải hộ bài kiểm tra tính điểm; dẫn dắt tự học bằng lộ trình và tự kiểm tra."),
        ("Quản trị HITL", GOLD, "Giảng viên nhập PDF/PPTX/OCR, duyệt nội dung và quản lý phiên bản ngay trên web."),
    ]
    cx = Inches(0.88)
    for ctitle, cc, cdesc in closing_cards:
        add_rect(s12, cx, Inches(4.06), Inches(2.26), Inches(1.66), fill=PAPER, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.04)
        add_text(s12, cx + Inches(0.16), Inches(4.22), Inches(1.94), Inches(0.32), ctitle,
                 size=13.2, font=FONT_SERIF, color=cc, bold=True)
        add_text(s12, cx + Inches(0.16), Inches(4.60), Inches(1.94), Inches(0.98), cdesc,
                 size=10.3, font=FONT_SANS, color=MUTED, line_spacing=1.28)
        cx += Inches(2.40)

    add_rect(s12, Inches(0.88), Inches(6.14), Inches(10.65), Inches(0.54), fill=PAPER, border=BORDER_PARCHMENT, border_pt=1.0, radius=0.06)
    add_rich_paragraphs(s12, Inches(1.08), Inches(6.30), Inches(10.25), Inches(0.26), [[
        ("Trải nghiệm ngay:   ", False, MUTED, 10.5, FONT_SANS),
        ("http://127.0.0.1:3000", True, WINE_DARK, 10.5, FONT_MONO),
        ("   ·   ", False, MUTED, 10.5, FONT_SANS),
        ("node trithuc/dev.mjs --port 3000", False, WINE_DARK, 10, FONT_MONO),
        ("   ·   ", False, MUTED, 10.5, FONT_SANS),
        ("node trithuc/tests/eval.mjs", False, WINE_DARK, 10, FONT_MONO),
    ]])

    prs.save(str(OUT_PPTX))
    print(f"Saved {OUT_PPTX} ({len(prs.slides)} slides)")


if __name__ == "__main__":
    build_deck()
