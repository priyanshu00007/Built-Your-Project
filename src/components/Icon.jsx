const PATHS = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h6a4 4 0 0 0 4-4V9',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  checklist: 'M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17',
  bookmark: 'M6 3h12v18l-6-4.2L6 21z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1.5A3.5 3.5 0 0 0 7.5 11M16 6h4v1.5A3.5 3.5 0 0 1 16.5 11M12 13v4M8.5 20h7M10 17h4',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8.2 13.9 7 22l5-2.8L17 22l-1.2-8.1',
  search: 'M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM16 16l5 5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  check: 'M4.5 12.5 9.5 17.5 19.5 6.5',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  timer: 'M12 8v4.5l3 1.8M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9 1.5h6M19 5l1.5 1.5',
  play: 'M7.5 4.5v15l12-7.5z',
  pause: 'M8.5 5v14M15.5 5v14',
  reset: 'M4 4v6h6M20 20v-6h-6M5.6 15.2a7.5 7.5 0 0 0 12.5 2.3M18.4 8.8A7.5 7.5 0 0 0 5.9 6.5',
  flag: 'M5 21V4M5 5h11l-2 4 2 4H5',
  close: 'M6 6l12 12M18 6 6 18',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  shuffle: 'M3 7h3.5l7 10H17M14 7h6M17 4l3 3-3 3M17 14l3 3-3 3M3 17h3.5l2-3',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z',
  copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  download: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  upload: 'M12 15V3M7 8l5-5 5 5M4 19h16',
  trash: 'M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14',
  sliders: 'M4 6h16M7 4v4M4 12h16M15 10v4M4 18h16M10 16v4'
}

export default function Icon({ name, size = 17, strokeWidth = 1.7, filled = false, className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name] || PATHS.grid} />
    </svg>
  )
}