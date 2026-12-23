// v1 conserva la lectura embebida; v2 consulta el mismo bloque únicamente al abrirlo.
export function mountStudioAi({host,request,render}){
  const disclosure=host.querySelector("[data-aporta-disclosure]"),summary=disclosure.querySelector("summary"),body=host.querySelector("[data-aporta-body]"),window=host.querySelector("[data-aporta-window]"),link=host.querySelector("[data-aporta-link]");
  let mode=null,query="",active=false,loaded=false,pending=false,sequence=0;
  function reset(){
    sequence++;loaded=false;pending=false;host.removeAttribute("aria-busy");window.textContent="";link.hidden=true;link.removeAttribute("href");body.replaceChildren();
  }
  function message(text){const p=document.createElement("p");p.textContent=text;p.setAttribute("role","status");body.replaceChildren(p);}
  async function load(){
    if(mode!=="v2"||!active||!disclosure.open||loaded||pending)return;
    const id=++sequence;pending=true;host.setAttribute("aria-busy","true");message("Cargando comparación…");
    try{
      const value=await request("/api/sections/studio-ai"+(query?"?"+query:""));
      if(id!==sequence||!active)return;
      if(value?.schema_version!=="nexo-estudio-aporta-ia.v1"||!value.aporta_ia||typeof value.aporta_ia!=="object"||Array.isArray(value.aporta_ia))throw new Error("invalid_response");
      render(value.aporta_ia);loaded=true;
    }catch(error){
      if(id!==sequence||error.message==="authentication_required")return;
      message(error.message==="read_limit"?"No disponible: acota el periodo o los proyectos.":"No disponible ahora.");
      const retry=document.createElement("button");retry.type="button";retry.className="btn btn-outline";retry.textContent="Volver a intentar";retry.addEventListener("click",load);body.append(retry);
    }finally{if(id===sequence){pending=false;host.removeAttribute("aria-busy");}}
  }
  disclosure.addEventListener("toggle",()=>{if(disclosure.open)load();});
  return {
    setQuery(value){
      const params=new URLSearchParams(value);for(const key of [...params.keys()])if(key.startsWith("cursor_"))params.delete(key);params.sort();
      const next=params.toString();if(next===query)return;
      query=next;reset();if(mode==="v2"){message("Abre la comparación para consultar los datos.");load();}
    },
    update(value){
      if(value.schema_version==="nexo-estudio.v2"){
        if(mode!=="v2"){reset();disclosure.open=false;message("Abre la comparación para consultar los datos.");}
        mode="v2";host.dataset.version=mode;host.hidden=false;summary.hidden=false;if(!pending)host.removeAttribute("aria-busy");load();
      }else{
        reset();mode="v1";host.dataset.version=mode;summary.hidden=true;disclosure.open=true;render(value.aporta_ia);
      }
    },
    setActive(value){active=value;if(active)load();else if(pending){reset();message("Abre la comparación para consultar los datos.");}},
    clear(){reset();mode=null;active=false;query="";disclosure.open=false;host.hidden=true;}
  };
}
