// Prepare just the next few districts. Transfer the arrays, avoiding a copy on the main thread.
import { district } from './streets.js';
import { tracks } from './routes.js';
self.onmessage = ({ data }) => {
  const { city, id, version, budget } = data;
  const mesh = district(tracks[city], city, tracks[city].list[id], undefined, budget),
    g = mesh.geometry;
  let attributes = {},
    index = g.index.array,
    buffers = [index.buffer];
  for (let key of Object.keys(g.attributes)) {
    const attr = g.attributes[key];
    attributes[key] = [attr.array, attr.itemSize, attr.normalized];
    buffers.push(attr.array.buffer);
  }
  self.postMessage(
    {
      preview: data.preview,
      version,
      city,
      id,
      index,
      attributes,
      near: g.userData.near,
      cells: g.userData.cells,
    },
    buffers,
  );
  g.dispose();
  mesh.material.dispose();
};
