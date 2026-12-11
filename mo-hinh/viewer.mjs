import {models} from "./manifest.mjs";
import {draw, graphs} from "./graph.mjs";

const id = new URLSearchParams(location.search).get("id");
const model = models.find(item => item.id === id && item.kind);
if (!model || !Object.hasOwn(graphs, model.kind)) {
  document.querySelector("#error").textContent = "Không tìm thấy mô hình.";
} else {
  const graph = graphs[model.kind];
  const form = document.querySelector("form");
  const values = Object.fromEntries(model.parameters.map(parameter => [parameter.key, parameter.initial]));
  const number = new Intl.NumberFormat("vi", {maximumFractionDigits: 3});
  function render() {
    const marks = draw(document.querySelector("svg"), graph, values);
    document.querySelector("#points").textContent = marks.map(([x, y]) =>
      `${graph.labels[0]} = ${number.format(x)} · ${graph.labels[1]} = ${number.format(y)}`).join(" | ");
  }
  for (const parameter of model.parameters) {
    const label = document.createElement("label");
    const control = document.createElement(parameter.values ? "select" : "input");
    const value = document.createElement("output");
    label.append(`${parameter.label} `, value, control);
    if (parameter.values) {
      for (const option of parameter.values) control.append(new Option(number.format(option), option));
    } else {
      Object.assign(control, {type: "range", min: parameter.min, max: parameter.max, step: parameter.step});
    }
    control.value = parameter.initial;
    value.textContent = number.format(parameter.initial);
    control.addEventListener("input", () => {
      values[parameter.key] = Number(control.value);
      value.textContent = number.format(values[parameter.key]);
      render();
    });
    form.append(label);
  }
  form.addEventListener("submit", event => event.preventDefault());
  for (const field of ["title", "guide", "focus", "source", "limits"]) {
    document.getElementById(field).textContent = model[field];
  }
  document.title = model.title;
  document.querySelector("main").hidden = false;
  render();
}
