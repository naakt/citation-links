// The three explorer layouts use the same fitted graph and zoom stops.
export function bindExplorerZoom(graph, prefix) {
  const viewport = graph.parentElement;
  const control = name => document.getElementById(prefix + '-zoom-' + name);
  const levels = ['Fit', '150%', '200%', '300%'];
  let level = 0;

  function setLevel(next = 0) {
    const x = (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth);
    const y = (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight);
    level = Number.isInteger(next) ? Math.max(0, Math.min(next, levels.length - 1)) : 0;
    graph.dataset.zoom = String(level);
    control('level').textContent = levels[level];
    control('in').disabled = level === levels.length - 1;
    control('out').disabled = control('fit').disabled = level === 0;
    viewport.scrollLeft = level ? x * viewport.scrollWidth - viewport.clientWidth / 2 : 0;
    viewport.scrollTop = level ? y * viewport.scrollHeight - viewport.clientHeight / 2 : 0;
  }
  control('in').addEventListener('click', () => setLevel(level + 1));
  control('out').addEventListener('click', () => setLevel(level - 1));
  control('fit').addEventListener('click', () => setLevel(0));
  return setLevel;
}
