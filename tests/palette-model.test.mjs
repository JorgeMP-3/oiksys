import {test} from "node:test";
import assert from "node:assert/strict";
import {paletteGroups} from "../public/palette-model.js";

const index = [
  {kind:"App",name:"Plane",text:"Trabajo del equipo",href:"https://plane.oiksys.example/",icon:"plane"},
  {kind:"Página",name:"Inicio",text:"Tu día",href:"/",icon:"mcp"},
  {kind:"Guía",name:"Guía de campañas",text:"Cómo preparar tu campaña",href:"/guias/",icon:"plane"},
];
const sections = [{id:"results",name:"Resultados",href:"https://nexo.test/nexo/shell/#results"}];

test("el contexto aporta secciones y perfil, sin duplicar el Inicio público",()=>{
  const original=structuredClone(index), groups=paletteGroups(index,sections,true,"");
  assert.deepEqual(groups.map(g=>g.name),["Tu espacio","Aplicaciones","Guías y páginas","Acciones"]);
  assert.equal(groups[0].items[0].href,sections[0].href,"conserva la URL con base de la navegación");
  assert.equal(groups.flatMap(g=>g.items).some(i=>i.name==="Inicio"),false);
  assert.equal(groups.at(-1).items[0].action,"profile");
  assert.deepEqual(index,original,"el catálogo compartido con los atajos permanece intacto");
  assert.equal(paletteGroups(index,[],false,"").flatMap(g=>g.items).some(i=>i.name==="Inicio"),true);
});

test("busca sin tildes, prioriza la sección y no inventa resultados ni acciones",()=>{
  assert.deepEqual(paletteGroups(index,sections,false,"res").flatMap(g=>g.items).map(i=>i.name),["Resultados"]);
  assert.equal(paletteGroups(index,sections,false,"GUIA")[0].items[0].name,"Guía de campañas");
  assert.deepEqual(paletteGroups(index,sections,false,"mi perfil"),[]);
  assert.deepEqual(paletteGroups(index,sections,true,"sin coincidencia"),[]);
});
