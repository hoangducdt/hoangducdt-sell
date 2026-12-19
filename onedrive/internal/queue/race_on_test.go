//go:build race

package queue

const raceOn = true // (-race: everything ~20× slower; time bounds widened)
