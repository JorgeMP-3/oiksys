<?php
/** The door of the invented mail: who is who, their key for OikSys, and their mailbox with one press. Only for a lab: it asks for no password. */
class agency extends rcube_plugin
{
    private $people;

    public function init()
    {
        $this->people = json_decode(file_get_contents('/lab/keys.json'), true);
        $this->add_hook('startup', [$this, 'startup']);
        $this->add_hook('authenticate', [$this, 'authenticate']);
        $this->add_hook('user_create', [$this, 'named']);
    }

    private function asked()
    {
        $who = $_GET['_person'] ?? null;
        return is_string($who) && isset($this->people[$who]) ? $this->people[$who] : null;
    }

    public function startup($args)
    {
        $person = $this->asked();
        $inside = !empty($_SESSION['user_id']);
        if ($person && $inside) {
            if ($_SESSION['username'] !== $person['address']) {
                rcmail::get_instance()->kill_session();
                $this->go('./?_task=login&_person=' . $_GET['_person']);
            }
            $this->go('./?_task=mail');
        }
        if ($person) {
            $args['task'] = 'login';
            $args['action'] = 'login';
        } elseif (!$inside && $args['action'] !== 'login' && empty($_REQUEST['_remote'])) {
            $this->door();
        }
        return $args;
    }

    public function authenticate($args)
    {
        if ($person = $this->asked()) {
            $args = array_merge($args, ['user' => $person['address'], 'pass' => $person['key'], 'cookiecheck' => false, 'valid' => true]);
        }
        return $args;
    }

    public function named($args)
    {
        foreach ($this->people as $person) {
            if ($person['address'] === $args['user']) {
                $args['user_name'] = $person['name'];
            }
        }
        return $args;
    }

    private function go($where)
    {
        header('Location: ' . $where);
        exit;
    }

    private function door()
    {
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store');
        $rows = '';
        $out = '';
        foreach ($this->people as $id => $person) {
            [$name, $address, $key] = array_map('htmlspecialchars', [$person['name'], $person['address'], $person['key']]);
            $open = "<a class=\"open\" href=\"./?_task=login&amp;_person={$id}\" aria-label=\"Abrir el correo de {$name}\">Abrir su correo</a>";
            if ($id === 'out') {
                $out = "<h2>Lo que ha salido de la agencia</h2><p>Nada sale de verdad. Lo que se envía a un cliente se queda aquí.</p><p><a class=\"open\" href=\"./?_task=login&amp;_person=out\">Ver lo enviado fuera</a></p>";
                continue;
            }
            $rows .= "<li><div><h2>{$name}</h2>{$open}</div><dl><dt>Dirección</dt><dd><code>{$address}</code><button data-copy=\"{$address}\">Copiar</button></dd><dt>Clave para OikSys</dt><dd><code>{$key}</code><button data-copy=\"{$key}\">Copiar</button></dd></dl></li>";
        }
        echo str_replace(['{{rows}}', '{{out}}'], [$rows, $out], file_get_contents('/lab/web/door.html'));
        exit;
    }
}
