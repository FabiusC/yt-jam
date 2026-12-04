const PATHS = {
  previous: 'M6 5h2v14H6zM20 5v14L9 12z',
  skip: 'M16 5h2v14h-2zM4 5l11 7-11 7z',
  restart: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
  playPause: 'M4 5l9 7-9 7zM15 5h2v14h-2zM19 5h2v14h-2z',
  playNext: 'M4 4h16v2H4zM13 11v10h-2V11l-4 4-1.4-1.4L12 7.2l6.4 6.4L17 15z',
  add: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  remove: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z',
  drag: 'M4 8h16v2H4zM4 14h16v2H4z',
  down: 'M6 8.5l6 6 6-6L19.5 10 12 17.5 4.5 10z',
};

export default function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
