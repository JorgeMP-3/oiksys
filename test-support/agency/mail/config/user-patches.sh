#!/bin/bash
# Ubuntu confines every program called rsyslogd, also the one in here, and it would start again for ever. Postfix and Dovecot write their own logs, so it is not needed.
sed -i 's|^command=/usr/sbin/rsyslogd.*|command=/usr/bin/sleep infinity|' /etc/supervisor/conf.d/dms-services.conf
supervisorctl reread > /dev/null; supervisorctl update > /dev/null
