const paths = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  cap:'<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.2V16c3.8 3.2 8.2 3.2 12 0v-4.8M22 9v7"/>',
  book:'<path d="M3 5c3.2-.7 6.1.1 9 2.2C15 5.1 18 4.3 21 5v14c-3.1-.7-6.2 0-9 2-2.8-2-5.9-2.7-9-2zM12 7.2V21"/>',
  learning:'<path d="M3 6c3.1-.6 6.1.3 9 2.3 1.1-.8 2.3-1.5 3.5-1.9M3 6v13c3.4-.7 6.3.1 9 2 2.7-1.9 5.6-2.7 9-2V9.5M12 8.3V21"/><path d="m19 1 1 2.8L23 5l-3 1.1L19 9l-1.1-2.9L15 5l2.9-1.2z" fill="currentColor" stroke-width=".5"/>',
  library:'<path d="m2 8 10-5 10 5zM4 20h16M2 22h20M5 10v7m4.6-7v7m4.8-7v7m4.6-7v7"/>',
  bookmark:'<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z"/>',
  history:'<path d="M3.4 10a9 9 0 1 1 .2 5M3 4v6h6M12 7v5l3 2"/>',
  shield:'<path d="M12 2c2.7 1.7 5.2 2.5 8 2.8v6.7c0 4.8-3.3 8.1-8 10.5-4.7-2.4-8-5.7-8-10.5V4.8C6.8 4.5 9.3 3.7 12 2z"/><path d="m8.8 11.7 2.1 2.1 4.4-4.6"/>',
  folder:'<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11H3z"/>',
  search:'<circle cx="10.6" cy="10.6" r="6.7"/><path d="m16 16 4.9 4.9"/>',
  calendar:'<rect x="3.2" y="5" width="17.6" height="16" rx="2"/><path d="M7 3v4m10-4v4M3.5 10h17"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',down:'<path d="m6 9 6 6 6-6"/>',
  swap:'<path d="m8 8 4-4 4 4m-8 8 4 4 4-4"/>',
  searchBook:'<path d="M3 5.5c3.2-.8 6.1.1 9 2C15 5.6 18 4.7 21 5.5v12.7c-3.1-.8-6.2-.1-9 2-2.8-2.1-5.9-2.8-9-2zM12 7.5v12.7"/>',
  file:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  slides:'<rect x="3" y="4" width="18" height="13" rx="1.3"/><path d="M12 17v4m-4 0h8M7 8h7m-7 4h4"/>',
  clock:'<circle cx="12" cy="12" r="8.8"/><path d="M12 7v5l3.6 2"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  x:'<path d="m5 5 14 14M19 5 5 19"/>', check:'<path d="m4 12 5.3 5.3L20 6"/>',
  message:'<path d="M21 12a7 7 0 0 1-7 7H7l-5 3 1.8-6.2A8 8 0 0 1 3 12V9a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6z"/>',
  settings:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="9" cy="6" r="2" fill="white"/><circle cx="16" cy="12" r="2" fill="white"/><circle cx="7" cy="18" r="2" fill="white"/>',
  home:'<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7"/>', layers:'<path d="m2 8 10-5 10 5-10 5zM3 12.5l9 4.5 9-4.5M3 17l9 4.5 9-4.5"/>',
  sparkles:'<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z"/>',
  user:'<circle cx="12" cy="8" r="3.7"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',send:'<path d="m3 10 18-7-6 18-3.5-7.4L3 10zM11.5 13.6 21 3"/>',
};
export function icon(name,size=20) {
  return '<svg class="ui-icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||paths.book)+'</svg>';
}
