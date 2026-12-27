FROM archlinux:latest
RUN pacman -Syu --noconfirm --needed linux mkinitcpio systemd dbus polkit pam sudo niri mesa foot ttf-dejavu quickshell qt6-wayland qt6-5compat qt6-svg libnotify qt6-multimedia qt6-multimedia-ffmpeg inter-font ttf-material-symbols-variable jq grim xkeyboard-config gnome-keyring gcc go python iproute2 && pacman -Scc --noconfirm
RUN sed -i 's/^MODULES=.*/MODULES=(virtio_pci virtio_blk ext4)/; s/^HOOKS=.*/HOOKS=(base udev modconf block filesystems)/' /etc/mkinitcpio.conf \
 && mkinitcpio -c /etc/mkinitcpio.conf -k "$(ls /usr/lib/modules | head -n1)" -S autodetect -g /boot/sell.img \
 && cp "/usr/lib/modules/$(ls /usr/lib/modules | head -n1)/vmlinuz" /boot/sell-kernel
RUN printf '/dev/vda / ext4 rw,relatime 0 1\n' > /etc/fstab \
 && echo KEYMAP=us > /etc/vconsole.conf \
 && passwd -d root \
 && for u in an binh; do useradd -m -s /bin/bash "$u"; echo "$u:mk-$u" | chpasswd; done \
 && printf '[Service]\nType=idle\nExecStart=/bin/sh -c "echo sell-vm-ready; exec bash --norc --noprofile"\nEnvironment=HOME=/root PS1=\nStandardInput=tty\nStandardOutput=tty\nStandardError=tty\nTTYPath=/dev/ttyS0\nRestart=always\nTimeoutStopSec=1\n[Install]\nWantedBy=multi-user.target\n' > /etc/systemd/system/sell-shell.service \
 && systemctl enable sell-shell.service \
 && systemctl set-default multi-user.target && systemctl mask systemd-firstboot.service systemd-homed.service console-getty.service serial-getty@ttyS0.service mkinitcpio-generate-shutdown-ramfs.service
