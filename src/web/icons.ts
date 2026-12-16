const paths = {
  replay: 'M3 10a9 9 0 1 1 2 8M3 4v6h6M10 8.5l5 3.5-5 3.5z',
  compare: 'M3 20h18M5 16v-5h3v5M11 16V7h3v9M17 16V3h3v13',
  pen: 'M3 21l5-1 13-13-4-4L4 16zM14 6l4 4M4 16l4 4',
  cube: 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  database: 'M4 5.5a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0V18a8 3.5 0 1 0 16 0V5.5 M4 12a8 3.5 0 1 0 16 0',
  short: 'M4 5h2M4 5v14h2M20 5h-2M20 5v14h-2M9 12h2m2 0h2M11 9v6m2-6v6',
  long: 'M4 5h2M4 5v14h2M20 5h-2M20 5v14h-2M8 9v6m4-8v10m4-8v6',
  waves: 'M2 6q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 18q2.5-3 5 0t5 0 5 0 5 0',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  dots: 'M3 3v18h18 M7 14h.8v.8H7zM10 8h.8v.8H10zM15 12h.8v.8H15zM19 5h.8v.8H19z',
  spectrum: 'M3 10v4m3-8v12m3-9v6m3-13v20m3-15v10m3-12v14m3-9v4',
  checklist: 'M2 6l2 2 4-4M11 6h10M2 13l2 2 4-4m3 2h10M3 20h3m5 0h10',
  external: 'M6 18 18 6M7 6h11v11',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  ok: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0 M8 12l2.8 2.8 5.4-5.6',
  wait: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0 M12 6.5V12l3.5 2',
  alert: 'M10.3 4a2 2 0 0 1 3.4 0l8.2 14a2 2 0 0 1-1.7 3H3.8a2 2 0 0 1-1.7-3z M12 9v5m0 3h.01',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  close: 'M6 6l12 12M18 6 6 18',
  inspect: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  next: 'm9 6 6 6-6 6',
}
export type Icon = keyof typeof paths
export function icon(name: Icon) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
