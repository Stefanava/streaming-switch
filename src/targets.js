// The platforms you can switch to, and what each one supports. Only Tidal so far: adding another means writing
// its compare, migrate and undo scripts and listing them here. Everything else (the dashboard, receipts, the
// server) reads the target from here or from the comparison results, so it isn't tied to Tidal.
export const TARGETS = {
  tidal: {
    name: 'Tidal',
    migrate: 'src/migrate.js',
    undo: 'src/undo.js',
    albumSearch: 'data/tidal-album-search.json',
  },
};
export const DEFAULT_TARGET = 'tidal';
export const targetFor = (id) => TARGETS[id ?? DEFAULT_TARGET] ?? null;
