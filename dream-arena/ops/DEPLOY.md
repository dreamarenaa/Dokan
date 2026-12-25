# Dream Arena demo deployment

The Dreamarena self-hosted GitHub Actions runner publishes a static demo to
`/var/www/dreamarena/current/public`. No payment worker, wallet secrets or live
financial API are enabled by this deployment.

## First-time server setup

Point the DNS A record for dreamarena.one to the second server's public IPv4
address. Add an AAAA record only if IPv6 is configured. Make ports 80 and 443
reachable. On the second server, as an administrator, provision the directory
for the actual runner service user (the commands below assume github-runner).

```bash
sudo apt-get update
sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo install -d -o github-runner -g github-runner -m 755 /var/www/dreamarena
```

Run the **Publish Dream Arena demo** workflow from the main branch in GitHub
Actions. Once it succeeds, install the site configuration:

```bash
sudo cp /var/www/dreamarena/current/nginx.conf /etc/nginx/sites-available/dreamarena.one
sudo ln -s /etc/nginx/sites-available/dreamarena.one /etc/nginx/sites-enabled/dreamarena.one
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d dreamarena.one
```

Check for an existing server block for this domain before installing the
configuration. If the domain is already configured, update that block instead.
Certbot requires public DNS and HTTP access. Subsequent releases switch the
current symlink without restarting Nginx.

```bash
curl -I https://dreamarena.one/
sudo systemctl status nginx --no-pager
```

The application is a demo. See the parent README for the remaining work before
accepting real funds.
