//go:build race

package daemon

const raceOn = true // (-race: everything ~20× slower; time bounds widened)
