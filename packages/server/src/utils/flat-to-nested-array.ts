/**
 * Groups rows under their parents using the configured ID fields. Each row
 * receives a children array. Rows whose parents are absent remain at the root.
 */
export const flatToNestedArray = (
  data,
  config = { id: 'id', parentId: 'parent_id' },
) => {
  const map = {};
  const nestedArray = [];

  data.forEach((item) => {
    map[item[config.id]] = item;
    map[item[config.id]].children = [];
  });

  data.forEach((item) => {
    const parentItemId = item[config.parentId];

    if (parentItemId && map[parentItemId]) {
      map[parentItemId].children.push(item);
    } else {
      nestedArray.push(item);
    }
  });
  return nestedArray;
};
