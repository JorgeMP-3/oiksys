require ["envelope", "subaddress", "fileinto", "imap4flags"];
if envelope :detail :is "to" "sent" {
  fileinto :flags "\\Seen" "Sent";
  stop;
}
