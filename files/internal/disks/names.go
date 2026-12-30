package disks

import (
	"regexp"
	"strings"
)

var plainName = regexp.MustCompile(`^[\w.+:@/-]+$`)

func namesOf(b *Block, links []string) []Name {
	var out []Name
	add := func(by, prefix, value string) {
		if value != "" && plainName.MatchString(value) {
			out = append(out, Name{By: by, Source: prefix + value})
		}
	}
	add("uuid", "UUID=", b.IdUUID)
	add("label", "LABEL=", b.IdLabel)
	add("partuuid", "PARTUUID=", b.PartUUID)
	add("partlabel", "PARTLABEL=", b.PartName)
	for _, by := range []string{"id", "path"} {
		add(by, "", clearest(links, "/dev/disk/by-"+by+"/"))
	}
	add("device", "", b.Device)
	return out
}

func clearest(links []string, folder string) string {
	found := ""
	for _, link := range links {
		name, inside := strings.CutPrefix(link, folder)
		if !inside {
			continue
		}
		if !strings.HasPrefix(name, "wwn-") && !strings.HasPrefix(name, "nvme-eui.") {
			return link
		}
		if found == "" {
			found = link
		}
	}
	return found
}

func sourceOf(b *Block, by string) string {
	if by == "" && b.Fstab != nil && b.Fstab.Source != "" {
		return b.Fstab.Source
	}
	for _, n := range b.Names {
		if n.By == by || by == "" && n.By == "uuid" {
			return n.Source
		}
	}
	return ""
}
