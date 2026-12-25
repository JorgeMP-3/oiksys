export function TrayMenu({ row, onLater, onOpen }) {
  const id = "tray-" + row.id;
  return (
    <div className="dropdown-menu tray-menu">
      <Button id={id + "-trigger"} size="sm" aria-haspopup="menu" aria-controls={id} aria-expanded="false" aria-label={`Más acciones de ${row.title}`}>⋯</Button>
      <div data-popover="" data-align="end" aria-hidden="true">
        <div role="menu" id={id} aria-labelledby={id + "-trigger"}>
          <div role="menuitem" tabIndex={-1} onClick={onLater}>Más tarde</div>
          <div role="menuitem" tabIndex={-1} onClick={onOpen}>Abrir</div>
          <div role="menuitem" tabIndex={-1} aria-disabled="true">Eliminar</div>
        </div>
      </div>
    </div>
  );
}
