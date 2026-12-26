const art: Record<string, string> = {
  matter:'<path d="M2 8c3.5 0 3.5-4 7-4s3.5 4 7 4c2 0 3.1-1.1 5-3M2 14c3.5 0 3.5-4 7-4s3.5 4 7 4c2 0 3.1-1.1 5-3M2 20c3.5 0 3.5-4 7-4s3.5 4 7 4c2 0 3.1-1.1 5-3"/>',
  bench:'<path d="M2 20h20M4 16V6m-2 2 2-2 2 2m14 8V5m-8 12v3M4 9l8 3 8-4M4 9h8l8 6"/><ellipse cx="12" cy="10" rx="2.3" ry="7.4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1m0-14.2L17 7M7 17l-2.1 2.1"/>',
  moon: '<path d="M20.8 14.5A9 9 0 0 1 9.5 3.2a9 9 0 1 0 11.3 11.3Z"/><path d="M17 3v5m-2.5-2.5h5"/>',
  uv: '<path d="M3 10h2.5c2.3 0 2.3-5 4.5-5s2.3 5 4.5 5 2.3-5 4.5-5H21M3 18h2.5c2.3 0 2.3-5 4.5-5s2.3 5 4.5 5 2.3-5 4.5-5H21"/>',
  stage:
    '<ellipse cx="12" cy="9.4" rx="9.2" ry="4.2"/><path d="M2.8 9.4v5c0 2.4 4.1 4.3 9.2 4.3s9.2-1.9 9.2-4.3v-5"/>',
  compare:
    '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m6-16h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M12 2v20"/>',
  book: '<path d="m3 5.5 1-.35c2.9-.96 5.68-.6 8 1.33 2.32-1.93 5.1-2.29 8-1.33l1 .35v13.4l-1-.36c-2.9-.95-5.68-.6-8 1.33-2.32-1.93-5.1-2.28-8-1.33l-1 .36ZM12 6.6v13"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  sweep: '<path d="m5 14 5-10h8l-5 10ZM2 19h19m-3-3 3 3-3 3m-14-6-2 3 2 3"/>',
  macro:
    '<path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  prism: '<path d="m4 18 7.5-14L20 18H4Zm-2-7 8 2 12-4m-11 4 11 1m-9-1 9 6"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  settings:
    '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  reset: '<path d="M3 4v6h6m-6 0a9 9 0 1 1 1.2 7"/>',
  drag: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  play: '<path d="m7 4 13 8-13 8Z"/>',
  chevron: '<path d="m8 5 7 7-7 7"/>',
  gallery:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  full: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  save: '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
  sample9:
    '<path d="m6 7 10-4 10 4 4 9-4 9-10 4-10-4-4-9Z M10 10l6-2 6 2 2 6-2 6-6 2-6-2-2-6Z M6 7l10 1L26 7l-2 9 2 9-10-1-10 1 2-9Z M2 16l8-6 6-7 6 7 8 6-8 6-6 7-6-7Z"/>',
  sample10:
    '<circle cx="16" cy="16" r="13"/><circle cx="16" cy="16" r="10.4"/><path d="M9 20.5 13 11l4 9.5m-6.4-3h5M19 14v4a2.3 2.3 0 0 0 4.6 0v-4 6.5"/>',
  sample11:
    '<g transform="rotate(-24 16 16)"><path d="M10 24C0 21-1 11 10 8c13-4 26 6 15 14l-4 2ZM16 11l5 2.5v5L16 21l-5-2.5v-5Z"/></g>',
  sample12:
    '<g transform="rotate(24 16 16)"><path d="M10 24C0 21-1 11 10 8c13-4 26 6 15 14l-4 2Z"/><path d="M8 17l6-5m-3 7 7-6m-3 7 7-6"/></g>',
  sample13:
    '<g transform="rotate(-24 16 16)"><path d="M3 16C7 5 25 5 29 16 25 27 7 27 3 16Z"/><path d="M3 16q13 7 26 0M7 15q4-5 11-4"/></g>',
  sample14:
    '<g transform="rotate(-24 16 16)"><path d="M3 18Q16-2 29 18v2H3Z"/><path d="M3 18q13-6 26 0M10 13l5-2"/></g>',
  sample15:
    '<g transform="rotate(-24 16 16)"><path d="M4 9q12 10 24 0v14q-12-10-24 0ZM4 9q12-6 24 0M4 23q12 6 24 0"/></g>',
  sample16:
    '<g transform="rotate(-24 16 16)"><path d="M3 19C5 3 27 3 29 19v4Q16 8 3 23ZM3 19q13-17 26 0M3 23q13 6 26 0"/></g>',
  sample0:
    '<g transform="rotate(-20 16 16)"><ellipse cx="16" cy="16" rx="13" ry="9"/><path d="M3.4 13.9h25.2M4.4 19.2h23.2M10 8v16m6-17v18m6-17v16"/></g>',
  sample1:
    '<g transform="rotate(-20 16 16)"><path d="M10 22.2C5.8 21 3 18.4 3 15.3 3 11 8.8 7.6 16 7.6S29 11 29 15.3c0 3.1-2.8 5.7-7 6.9H10Z"/><path d="M3 15.5v2c0 3 2.8 5.5 7 6.8h12c4.2-1.3 7-3.8 7-6.8v-2M9 15l6-4m-3 6 7-5"/></g>',
  sample2:
    '<ellipse cx="16" cy="16" rx="13" ry="8"/><path d="M3 16v3.5c0 4.4 5.8 8 13 8s13-3.6 13-8V16"/><ellipse cx="16" cy="11.8" rx="6" ry="4"/><ellipse cx="16" cy="11.8" rx="2.5" ry="1.55"/><path d="M10 12v3c0 2 2.7 3.8 6 3.8s6-1.8 6-3.8v-3M7 14.5h1m16 0h1M9 19h1m12 0h1m-8 2h2"/>',
  sample3: '<path d="m3 19 5-10 11-4 8 6 2 9-9 7-11-2-6-6Zm5-10 6 5 13-3m-13 3-5 11m5-11 6 13M3 19l7-1"/>',
  sample4: '<path d="M5 12 20 6l7.5 4.5L12 17 5 12Zm0 0-2 7 8.5 6.5 17-7-1-8M12 17l-.5 8.5M7 13.5l-1.1 6"/>',
  sample5:
    '<g transform="rotate(-21 16 16)"><ellipse cx="16" cy="13" rx="13" ry="8"/><ellipse cx="16" cy="13" rx="10" ry="5.7"/><path d="M3 13v6c0 4.4 5.8 8 13 8s13-3.6 13-8v-6M6.5 15c2.3-4.2 16.7-4.2 19 0M3.8 20c3 6.3 21.4 6.3 24.4 0"/></g>',
  sample6: '<path d="m3 13 6-7h14l6 7-13 14L3 13Zm0 0h26M9 6l3 7 4 14 4-14 3-7m-11 7 4-7 4 7"/>',
  sample7:
    '<path d="m3 19 8-3c3-1 3-6 6-7l7-3 5 6-8 3c-3 1-3 6-6 7l-7 3-5-6Zm5 6v2l7-3c3-1 3-6 6-7l8-3v-2M7 20l5-2m8-7 4-1"/>',
  sample8:
    '<g transform="rotate(-34 16 16)"><rect x="2" y="11" width="28" height="10" rx="5"/><path d="M8 11v10m16-10v10M8 14h16M8 18h16"/></g>'
}
export function icon(id: string, px = 19) {
  const large = id.startsWith('sample')
  return (
    '<svg aria-hidden="true" width="' +
    px +
    '" height="' +
    px +
    '" viewBox="0 0 ' +
    (large ? '32 32' : '24 24') +
    '" fill="none" stroke="currentColor" stroke-width="' +
    (large ? '1.35' : '1.6') +
    '" stroke-linecap="round" stroke-linejoin="round">' +
    art[id] +
    '</svg>'
  )
}
