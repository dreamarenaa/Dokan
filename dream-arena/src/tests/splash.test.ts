// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { finishSplash } from '../lib/finishSplash';

const html = readFileSync('index.html', 'utf8');
const css = readFileSync('public/splash/splash.css', 'utf8');
const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)![1];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.innerHTML = '';
  delete document.documentElement.dataset.theme;
  document.head.querySelectorAll('[data-test-splash]').forEach(node => node.remove());
});

describe('boot splash', () => {
  it.each(['light', 'dark'])('sets %s before the app starts', mode => {
    localStorage.setItem('dream-arena-appearance-v1', JSON.stringify({ mode }));
    new Function(bootstrap)();
    expect(document.documentElement.dataset.theme).toBe(mode);
    const style = document.createElement('style');
    style.dataset.testSplash = '';
    style.textContent = css;
    document.head.append(style);
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    document.body.innerHTML = body.innerHTML;
    const splash = document.getElementById('arena-boot-splash')!;
    expect(getComputedStyle(splash).backgroundColor).toBe(mode === 'light' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
    expect(getComputedStyle(splash.querySelector('.arena-boot-mark')!).filter)
      .toBe(mode === 'light' ? 'brightness(0)' : 'brightness(0) invert(1)');
    expect(splash.querySelector('[aria-label="Powered by Gram"]')).not.toBeNull();
  });

  it('starts fading as soon as the app is ready and removes the overlay once', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    document.body.innerHTML = '<div id="arena-boot-splash"></div>';
    const splash = document.getElementById('arena-boot-splash')!;
    finishSplash();
    expect(splash.dataset.leaving).toBe('true');
    finishSplash();
    splash.dispatchEvent(new Event('transitionend'));
    expect(document.getElementById('arena-boot-splash')).toBeNull();
    vi.runAllTimers();
    finishSplash();
    expect(document.getElementById('arena-boot-splash')).toBeNull();
  });

  it('removes immediately when reduced motion is requested', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    document.body.innerHTML = '<div id="arena-boot-splash"></div>';
    finishSplash();
    expect(document.getElementById('arena-boot-splash')).toBeNull();
  });
});
