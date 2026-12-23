// Ícones de traço único, 24x24, desenhados com a mesma espessura.
const PATHS = {
  panel: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', card: 'M3 6h18v12H3zM3 10h18M7 15h3', target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  chart: 'M4 20V4M4 20h16M8 16v-4M13 16V8M18 16v-6', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  plus: 'M12 5v14M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', check: 'M5 12l5 5 9-10', undo: 'M9 14l-5-5 5-5M4 9h9a6 6 0 0 1 0 12h-2',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14', logout: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', repeat: 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3', archive: 'M4 5h16v4H4zM6 9v11h12V9M10 13h4', ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12',
  utensils: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1-3 4-3 8h3zM17 11v10', home: 'M4 11l8-7 8 7M6 10v10h12V10', bus: 'M5 5h14v12H5zM5 11h14M8 17v3M16 17v3M8 14h.01M16 14h.01', fuel: 'M5 20V5h9v15M3 20h13M8 9h3M14 11h2v6a2 2 0 0 0 4 0V9l-3-3',
  heart: 'M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z', book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11', smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14c1 2 7 2 8 0M9 9h.01M15 9h.01', bag: 'M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0',
  file: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01', wallet: 'M4 7h15v13H4zM4 7l11-4v4M15 13h4', laptop: 'M6 5h12v10H6zM3 19h18', tool: 'M14 7a4 4 0 0 1 5-4l-2 3 1 1 3-2a4 4 0 0 1-5 5L8 18a2 2 0 1 1-3-3l8-7z', percent: 'M6 18L18 6M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', trend: 'M4 16l5-5 4 4 7-8M15 7h5v5',
};
export const CATEGORY_ICONS = ['tag', 'utensils', 'home', 'bus', 'fuel', 'heart', 'book', 'smile', 'repeat', 'bag', 'card', 'file', 'wallet', 'laptop', 'tool', 'percent', 'trend'];

export function icon(name, className = 'icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', className); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name] || PATHS.tag);
  svg.append(path);
  return svg;
}
