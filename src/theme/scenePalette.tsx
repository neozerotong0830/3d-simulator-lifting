import React, { createContext, useContext, useEffect, useState } from 'react';

export type EfTheme = 'light' | 'dark';

export interface ScenePalette {
  theme: EfTheme;
  bg: string;
  fog: string;
  gridCell: string;
  gridSection: string;
  ink: string; // primary lines / structure
  steel: string; // main boom, machinery
  mid: string; // jib, secondary lines
  soft: string; // faint reference lines
  fill: string; // chip-grey solid fills (buildings, pads)
  panel: string;
  accent: string; // the one signal colour
}

const LIGHT: ScenePalette = {
  theme: 'light',
  bg: '#e9e7df',
  fog: '#e9e7df',
  gridCell: '#d2cebf',
  gridSection: '#a8a495',
  ink: '#161616',
  steel: '#2c2c2a',
  mid: '#85827a',
  soft: '#aaa69a',
  fill: '#cfcbbd',
  panel: '#fffefa',
  accent: '#ffb31f',
};

const DARK: ScenePalette = {
  theme: 'dark',
  bg: '#131311',
  fog: '#131311',
  gridCell: '#232220',
  gridSection: '#3a3833',
  ink: '#ededed',
  steel: '#d4d3ce',
  mid: '#8f8d86',
  soft: '#55534d',
  fill: '#34322d',
  panel: '#24221e',
  accent: '#ffb31f',
};

export const ScenePaletteContext = createContext<ScenePalette>(LIGHT);
export const useScenePalette = () => useContext(ScenePaletteContext);

function readTheme(): EfTheme {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark' || t === 'light') return t;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Follows <html data-theme> so the WebGL scene flips together with the page. */
export function useEfTheme(): EfTheme {
  const [theme, setTheme] = useState<EfTheme>(readTheme);
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(readTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

export const paletteFor = (theme: EfTheme): ScenePalette => (theme === 'dark' ? DARK : LIGHT);

export const ScenePaletteProvider: React.FC<{ palette: ScenePalette; children: React.ReactNode }> = ({
  palette,
  children,
}) => <ScenePaletteContext.Provider value={palette}>{children}</ScenePaletteContext.Provider>;
