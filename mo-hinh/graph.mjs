export const graphs = {
  parabola: {
    x: [-6, 6], y: [-9, 9], labels: ["x", "y"],
    evaluate: ({a, h, k}, x) => a * (x - h) ** 2 + k,
    marks: ({h}) => [h - 1, h, h + 1],
  },
  ohm: {
    x: [0, 12], y: [0, 6], labels: ["U (V)", "I (A)"],
    evaluate: ({r}, u) => u / r,
    marks: ({u}) => [u],
  },
};

export function draw(svg, graph, parameters) {
  const width = 500, height = 320, left = 54, top = 28, right = 477, bottom = 275;
  const [xMin, xMax] = graph.x, [yMin, yMax] = graph.y;
  const px = x => left + (x - xMin) / (xMax - xMin) * (right - left);
  const py = y => bottom - (y - yMin) / (yMax - yMin) * (bottom - top);
  const add = (parent, tag, attrs, value) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, attribute] of Object.entries(attrs)) node.setAttribute(key, attribute);
    if (value !== undefined) node.textContent = value;
    parent.append(node);
    return node;
  };
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  add(svg, "title", {}, `Đồ thị ${graph.labels[1]} theo ${graph.labels[0]}`);
  const clip = add(svg, "clipPath", {id: "plot-clip"});
  add(clip, "rect", {x: left, y: top, width: right - left, height: bottom - top});
  const grid = add(svg, "g", {stroke: "#475569"});
  const ticks = add(svg, "g", {fill: "#cbd5e1", "font-size": 13});
  for (let i = 0; i <= 6; i++) {
    const x = xMin + (xMax - xMin) * i / 6;
    const y = yMin + (yMax - yMin) * i / 6;
    add(grid, "line", {x1: px(x), x2: px(x), y1: top, y2: bottom});
    add(grid, "line", {x1: left, x2: right, y1: py(y), y2: py(y)});
    add(ticks, "text", {x: px(x), y: bottom + 19, "text-anchor": "middle"}, x);
    add(ticks, "text", {x: left - 9, y: py(y) + 4, "text-anchor": "end"}, y);
  }
  add(ticks, "text", {x: right, y: height - 4, "text-anchor": "end"}, graph.labels[0]);
  add(ticks, "text", {x: left, y: 17}, graph.labels[1]);
  const plot = add(svg, "g", {"clip-path": "url(#plot-clip)"});
  const points = Array.from({length: 181}, (_, i) => {
    const x = xMin + (xMax - xMin) * i / 180;
    return `${px(x)},${py(graph.evaluate(parameters, x))}`;
  });
  add(plot, "polyline", {points: points.join(" "), fill: "none", stroke: "#7dd3fc", "stroke-width": 3});
  return graph.marks(parameters).map(x => {
    const y = graph.evaluate(parameters, x);
    add(plot, "circle", {cx: px(x), cy: py(y), r: 5, fill: "#fbbf24"});
    return [x, y];
  });
}
