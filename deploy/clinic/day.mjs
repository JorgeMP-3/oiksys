// Invented staff and families.
export const staff = {
  ines: { name: "Inés Avellano", role: "admin" },
  lara: { name: "Lara Fresno", role: "vet" },
  hugo: { name: "Hugo Brezo", role: "vet" },
  alba: { name: "Alba Naranjo", role: "assistant" },
  elia: { name: "Elia Romero", role: "reception" },
};
export const patients = [
  ["Luna", "Prado", "Gata", "4 años"],
  ["Tobi", "Risco", "Perro", "7 años"],
  ["Nube", "Junco", "Coneja", "2 años"],
  ["Kira", "Tejo", "Perra", "2 meses"],
  ["Pipo", "Senda", "Gato", "11 años"],
  ["Miel", "Otero", "Perra", "5 años"],
  ["Ciro", "Soto", "Cobaya", "1 año"],
  ["Lola", "Aliso", "Gata", "3 años"],
].map(([name, family, species, age]) => ({ name, family, species, age }));
