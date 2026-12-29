// Netflix mounts only a window of each carousel. Read the row's public title
// metadata in the page world, without changing React state or the backing list.
(() => {
  const loading = new WeakSet();

  function currentFiber(element) {
    const key = Object.keys(element).find(name => name.startsWith('__reactFiber'));
    const fiber = element[key];
    if (!fiber?.alternate) return fiber;
    let root = fiber;
    while (root.return) root = root.return;
    return root.stateNode?.current === root.alternate ? fiber.alternate : fiber;
  }

  function carousel(row) {
    const link = row.querySelector('[data-virtual-slot] a[data-uia][href*="jbv="]');
    if (!link) return;
    let list;
    for (let node = currentFiber(link); node; node = node.return) {
      const props = node.memoizedProps;
      if (props?.totalCount && Array.isArray(props.children)) list = props;
      const entities = props?.sectionFragment?.entities;
      if (list && entities?.edges) return { list, entities };
    }
  }

  function read(row) {
    const data = carousel(row);
    if (!data) return;
    const { list, entities } = data;
    const items = [];
    for (const [index, child] of list.children.entries()) {
      const props = child?.props;
      const entity = entities.edges[index]?.node?.unifiedEntity;
      if (!props?.videoId || !props.title || !props.image?.url) return;
      if (String(entity?.videoId) !== String(props.videoId)) return;
      items.push({
        netflixId: String(props.videoId),
        title: props.title,
        year: entity.releaseYear,
        type: entity.__typename === 'Show' ? 'series' : 'movie',
        image: props.image.url,
        image2x: props.image.urlHighRes,
        position: props.playableInfo?.bookmarkPosition,
        duration: props.playableInfo?.runtime,
      });
    }
    const total = entities.pageInfo?.hasNextPage ? list.totalCount : items.length;
    const detail = JSON.stringify({ items, total });
    row.dispatchEvent(new CustomEvent('mytrim:titles', { detail }));
  }

  async function loadMore(row) {
    const data = carousel(row);
    if (!data || !data.entities.pageInfo?.hasNextPage || loading.has(row)) return;
    if (typeof data.list.getMore !== 'function') return;
    loading.add(row);
    try {
      await data.list.getMore();
    } finally {
      loading.delete(row);
      row.dispatchEvent(new Event('mytrim:loaded'));
    }
  }

  document.addEventListener('mytrim:read', event => {
    if (event.target.matches?.('.carousel-row')) read(event.target);
  });
  document.addEventListener('mytrim:more', event => {
    if (event.target.matches?.('.carousel-row')) loadMore(event.target).catch(() => {});
  });
})();
