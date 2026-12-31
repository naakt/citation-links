# Lock down a dedicated Debian 13 game VPS

Target: **Debian 13, 1 vCPU / 1 GiB RAM / 25 GB system SSD + 20 GB attached SSD**. The guard adds no permanent daemon beyond a one-shot boot service; Caddy/Node memory limits remain 128/448 MiB. Build/test the disposable container off-host. This incorporates #85, do not separately apply that older proposal.

Use a reviewed, root-owned checkout containing `deploy/vps/harden.py`. Run from the repository root in an existing SSH session. These are separate host operations. Installing or releasing the game never starts them. Pages does not use this script.

**Keep the original SSH session open, arrange provider console access and test both human and agent logins before starting.** Take a snapshot and private backups first. The tool never writes to SSH configuration, authorized keys, known hosts, host keys, user accounts or home directories. It never reloads SSH, changes login methods, disables root access or rotates a key. The SSH configuration checks show defaults only. Match rules and external key sources still apply.

## 1. Check the boundaries

Use the firewall only for one public network interface with direct OpenSSH access. It permits new inbound TCP connections on 80, 443 and discovered SSH ports from any source already allowed by other filters. Restrict SSH at the provider firewall to **all** trusted human and agent egress ranges, including IPv6 where applicable. Keep the existing rules until you verify those ranges. Do not guess an agent address.

The host filter covers IPv4 and IPv6 on the selected interface before Docker destination NAT. It allows return traffic, ICMP and DHCP replies. It drops other inbound traffic there, including UDP 443, VPN listeners and other published Docker ports. Outbound traffic and other interfaces are unaffected. It does not open ports denied by other rules.

**Skip the firewall trial** for VPN, tunnel, jump infrastructure dependent on another inbound service, SSH socket activation without a visible sshd listener, multiple public interfaces, or a firewall manager that reloads the full ruleset. Review those separately. Do not start or reload the stock nftables service over Docker. Its configuration may flush existing tables. The guard creates only its own table. Keep the provider perimeter in place during boot and upgrades.

## 2. Prepare packages and updates

Review pending security updates and the package plan in a maintenance window. Package installation is separate because it can restart services. Do not replace local SSH configuration during upgrades.

```sh
sudo apt-get update
sudo apt-get install --no-remove python3 nftables iproute2 procps unattended-upgrades
ip -br address
ip route show default
ip -6 route show default
sudo ss -lntup
sudo nft list ruleset
sudo systemctl list-timers 'apt-*'
sudo unattended-upgrade --dry-run --debug
```

Check the security origins and daily APT timers. If needed, use `sudo dpkg-reconfigure -plow unattended-upgrades` and review `apt-config dump` for daily update and unattended-upgrade intervals of 1. Schedule kernel reboots and Docker updates separately. Do not enable unattended reboots during a trial. Keep the Docker socket private and limit Docker group membership to administrators.

## 3. Preview and optionally apply kernel protections

Replace `ens3` with the actual public interface. If already root, omit sudo. The script uses the server-side port of SSH_CONNECTION, effective sshd ports and live sshd TCP listeners. Repeat `--ssh-port 2223` on **both** plan and trial only for additional verified server-side SSH ports. Never supply an external NAT port in place of the local listener.

```sh
sudo --preserve-env=SSH_CONNECTION python3 -I deploy/vps/harden.py plan --interface ens3
sudo python3 -I deploy/vps/harden.py baseline
```

The plan checks syntax without changing firewall policy. The optional baseline restricts kernel pointer and log exposure, protects shared-directory links and ignores broadcast echo and bogus ICMP error responses. It writes only `/etc/sysctl.d/90-citation-guard.conf` and applies that file. Check for conflicting local settings before applying. It does not change IP forwarding or Docker networking.

## 4. Trial and confirm

Review every port in the plan. A missing or unverified direct SSH connection stops the trial. Use one operator at a time.

```sh
sudo --preserve-env=SSH_CONNECTION python3 -I deploy/vps/harden.py trial --interface ens3
sudo systemctl list-timers citation-guard-revert.timer
```

The timer is armed before the filter is loaded. Within five minutes open **fresh, independent** human and agent SSH connections using their existing keys. Disable SSH connection multiplexing for this test with `ssh -o ControlMaster=no -o ControlPath=none your-host-alias`. Verify HTTPS from another network if deployed. If either login fails, do not confirm. The timer removes the trial table automatically. Recheck access and run remove before retrying.

Only after both paths work, run the following from the second independent SSH session. The script checks for a different connection tuple, not the identity of the agent. The operator must verify both logins.

```sh
sudo --preserve-env=SSH_CONNECTION python3 -I deploy/vps/harden.py confirm
sudo python3 -I deploy/vps/harden.py status
sudo systemctl is-enabled citation-guard.service
```

The service loads the saved rules on the next boot. It is normally inactive until then. Check status and both login paths again after a scheduled reboot. Review exposure after every firewall or Docker change. Remove and repeat the trial **before** changing the SSH port or public interface.

## 5. Recovery

From the retained session or provider console, use the matching checkout. Removing the guard does not change the provider firewall. Removing the kernel profile leaves live values in place until the next reboot.

```sh
sudo python3 -I deploy/vps/harden.py remove
sudo python3 -I deploy/vps/harden.py remove-baseline
```

For partial installation or modified files, inspect `/etc/citation-guard/`, `/etc/systemd/system/citation-guard.service` and the timer. If necessary, disable the guard service, stop its revert timer and delete **only** the verified guard table with `sudo nft delete table inet citation_guard`. Never flush the ruleset. Check existing files before removing anything manually. The filter cannot recover from an independent provider firewall change.

References include [Debian nftables](https://manpages.debian.org/trixie/nftables/nft.8.en.html), [systemd-run](https://manpages.debian.org/trixie/systemd/systemd-run.1.en.html), [Debian unattended upgrades](https://wiki.debian.org/UnattendedUpgrades) and [Docker packet filtering](https://docs.docker.com/engine/network/packet-filtering-firewalls/).

