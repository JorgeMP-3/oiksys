<?php
// Nobody types a password here: agency.php signs in with the key of each invented person. Whoever reaches this address can open every mailbox, so it stays inside the private network.
$tls = ['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => 'correo.tejado.test', 'cafile' => '/lab/root.crt']];
$config['imap_conn_options'] = $tls;
$config['smtp_conn_options'] = $tls;
$config['product_name'] = 'Correo de Agencia Tejado';
$config['language'] = 'es_ES';
$config['timezone'] = 'Europe/Madrid'; // The hours that OikSys says.
$config['date_format'] = 'd/m/Y';
$config['date_long'] = 'd/m/Y H:i';
$config['session_storage'] = 'php'; // In a file. In its database every visit waits for the disk, and with the machine loaded the page took up to fifteen seconds.
$config['no_save_sent_messages'] = true; // The server keeps the copy (config/sent.pcre).
$config['default_list_mode'] = 'threads';
$config['autoexpand_threads'] = 1;
$config['sent_mbox'] = 'Sent';
$config['drafts_mbox'] = 'Drafts';
$config['junk_mbox'] = 'Junk';
$config['trash_mbox'] = 'Trash';
