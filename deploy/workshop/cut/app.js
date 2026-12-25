const form = document.querySelector("form");
const metres = new Intl.NumberFormat("es-ES", { style: "unit", unit: "meter", maximumFractionDigits: 3 });
function calculate() {
  const { lengthCm, pieces } = form.elements;
  form.querySelector("output").value = form.checkValidity()
    ? metres.format(lengthCm.valueAsNumber * pieces.valueAsNumber / 100) : "—";
}
form.addEventListener("input", calculate);
form.addEventListener("submit", event => event.preventDefault());
calculate();
