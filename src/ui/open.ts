/** What the page shows: the game, or a prototype on a page of its own at `?walk`. */
if (new URLSearchParams(window.location.search).has('walk')) {
  const { openWalk } = await import('./crawl/walkPage.ts');
  openWalk(document.getElementById('game') as HTMLElement);
} else {
  await import('./main.ts');
}

export {};
