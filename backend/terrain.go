package main

import (
	"encoding/binary"
	"math"
	"sync"
)

// Terrain geometry constants matching src/game/terrain3d.ts.
const (
	PlayableHalfWidth = 31.0
	TerrainHalfWidth  = 86.0
	ChunkLength       = 160.0
	ChunkSegX         = 76
	ChunkSegZ         = 62
	ChunkVertexCount  = (ChunkSegX + 1) * (ChunkSegZ + 1) // 4,851 vertices
	ChunkFloatsPerVtx = 4                                 // height (Y), R, G, B
	ChunkByteLength   = ChunkVertexCount * ChunkFloatsPerVtx * 4
	BombGravity       = 26.5
)

type rgb struct{ r, g, b float32 }

var (
	colorSand      = rgb{0.9098039, 0.8, 0.57254905}      // #E8CC92
	colorDuneShade = rgb{0.80784315, 0.61960787, 0.372549} // #CE9E5F
	colorCliffBase = rgb{0.7529412, 0.49411765, 0.2901961} // #C07E4A
	colorCliffMid  = rgb{0.62352943, 0.36862746, 0.2039216} // #9F5E34
	colorCliffHigh = rgb{0.48235294, 0.2627451, 0.14901961} // #7B4326
	colorCliffCap  = rgb{0.8352941, 0.60784316, 0.38431373} // #D59B62
)

func lerpRGB(a, b rgb, t float32) rgb {
	if t < 0 {
		t = 0
	} else if t > 1 {
		t = 1
	}
	return rgb{
		r: a.r + (b.r-a.r)*t,
		g: a.g + (b.g-a.g)*t,
		b: a.b + (b.b-a.b)*t,
	}
}

// GroundHeightAt computes the exact deterministic sculpted desert canyon elevation matching src/game/terrain3d.ts.
func GroundHeightAt(x, z float64) float64 {
	dune1 := math.Sin(x*0.095+z*0.042) * 0.54
	dune2 := math.Cos(x*0.045-z*0.085) * 0.38
	micro := math.Sin(x*0.23+z*0.19) * 0.16
	floorHeight := 0.65 + dune1 + dune2 + micro

	absX := math.Abs(x)
	phase := 0.0
	if x > 0 {
		phase = 1.7
	}
	canyonEdge := PlayableHalfWidth + 2.5 +
		math.Sin(z*0.028)*3.2 +
		math.Cos(z*0.065+phase)*1.9

	if absX <= canyonEdge {
		if floorHeight < 0 {
			return 0
		}
		return floorHeight
	}

	wallDist := absX - canyonEdge
	wallFactor := wallDist / 26.0
	if wallFactor > 1.0 {
		wallFactor = 1.0
	}
	smoothRise := wallFactor * wallFactor * (3.0 - 2.0*wallFactor)
	terrace := math.Floor(smoothRise*4.5)*0.24 + smoothRise*0.76
	ridgeNoise := math.Sin(z*0.07+x*0.11)*2.2 + math.Cos(z*0.15-x*0.08)*1.15

	res := floorHeight + terrace*22.0 + ridgeNoise*wallFactor
	if res < 0 {
		return 0
	}
	return res
}

// Pool of pre-allocated 77.6 KB binary buffers to eliminate heap churn during terrain generation.
var chunkBufPool = sync.Pool{
	New: func() any {
		buf := make([]byte, ChunkByteLength)
		return &buf
	},
}

// BuildCanyonChunkBinary fills a packed little-endian Float32 buffer [y, r, g, b, ...] matching Three.js PlaneGeometry order.
func BuildCanyonChunkBinary(zCenter float64, dst []byte) int {
	width := TerrainHalfWidth * 2.0
	halfW := TerrainHalfWidth
	halfL := ChunkLength * 0.5
	segW := width / float64(ChunkSegX)
	segL := ChunkLength / float64(ChunkSegZ)

	offset := 0
	// Matches Three.js PlaneGeometry rotated -PI/2 around X:
	// row iz from 0..ChunkSegZ spans lz from -halfL to +halfL, col ix spans lx from -halfW to +halfW.
	for iz := 0; iz <= ChunkSegZ; iz++ {
		lz := -halfL + float64(iz)*segL
		wz := lz + zCenter
		for ix := 0; ix <= ChunkSegX; ix++ {
			lx := -halfW + float64(ix)*segW
			h := GroundHeightAt(lx, wz)

			var c rgb
			switch {
			case h < 1.65:
				t := float32((h - 0.1) / 1.55)
				c = lerpRGB(colorDuneShade, colorSand, t)
			case h < 7.5:
				t := float32(math.Pow((h-1.65)/5.85, 0.72))
				c = lerpRGB(colorSand, colorCliffBase, t)
			case h < 16.5:
				t := (h - 7.5) / 9.0
				strata := math.Sin(h*1.55) * 0.16
				c = lerpRGB(colorCliffBase, colorCliffMid, float32(t+strata))
				if math.Sin(h*2.4) > 0.55 {
					c = lerpRGB(c, colorCliffHigh, 0.25)
				}
			default:
				t := float32((h - 16.5) / 6.5)
				c = lerpRGB(colorCliffHigh, colorCliffCap, t)
			}

			binary.LittleEndian.PutUint32(dst[offset:offset+4], math.Float32bits(float32(h)))
			binary.LittleEndian.PutUint32(dst[offset+4:offset+8], math.Float32bits(c.r))
			binary.LittleEndian.PutUint32(dst[offset+8:offset+12], math.Float32bits(c.g))
			binary.LittleEndian.PutUint32(dst[offset+12:offset+16], math.Float32bits(c.b))
			offset += 16
		}
	}
	return offset
}

type CCIPRequest struct {
	X               float64 `json:"x"`
	Y               float64 `json:"y"`
	Z               float64 `json:"z"`
	VX              float64 `json:"vx"`
	VZ              float64 `json:"vz"`
	AimAngle        float64 `json:"aimAngle"`
	PitchAngle      float64 `json:"pitchAngle"`
	SpeedMultiplier float64 `json:"speedMultiplier"`
	ScrollSpeed     float64 `json:"scrollSpeed"`
}

type CCIPPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type CCIPResponse struct {
	Impact        CCIPPoint   `json:"impact"`
	TimeToImpact  float64     `json:"timeToImpact"`
	TrajectoryArc []CCIPPoint `json:"trajectoryArc"`
}

// SolveCCIPBallistics computes the exact parabolic Mk-82 CCIP impact point and 15-point trajectory arc.
func SolveCCIPBallistics(req CCIPRequest) CCIPResponse {
	speedMult := req.SpeedMultiplier
	if speedMult < 0.4 || speedMult > 2.5 || math.IsNaN(speedMult) {
		speedMult = 1.0
	}
	scrollSpeed := req.ScrollSpeed
	if scrollSpeed <= 0 || scrollSpeed > 120 || math.IsNaN(scrollSpeed) {
		scrollSpeed = 14.2
	}

	forwardScroll := scrollSpeed * speedMult
	bVx := req.VX*0.42 + math.Sin(req.AimAngle)*5.2
	diveBoost := 0.0
	if -req.PitchAngle > 0 {
		diveBoost = -req.PitchAngle * 8.0
	}
	bVy0 := -2.2 - diveBoost
	bVz := -(forwardScroll * 2.15) + req.VZ*0.35 - 10.5

	dropHeight := req.Y - 0.65 - GroundHeightAt(req.X, req.Z-16.0)
	if dropHeight < 2.0 {
		dropHeight = 2.0
	}

	disc := bVy0*bVy0 + 2.0*BombGravity*dropHeight
	if disc < 0.01 {
		disc = 0.01
	}
	tImpact := (bVy0 + math.Sqrt(disc)) / BombGravity

	ccipX := req.X + bVx*tImpact
	if ccipX < -(PlayableHalfWidth - 1.0) {
		ccipX = -(PlayableHalfWidth - 1.0)
	} else if ccipX > (PlayableHalfWidth - 1.0) {
		ccipX = PlayableHalfWidth - 1.0
	}
	ccipZ := req.Z - 0.4 + bVz*tImpact
	ccipY := GroundHeightAt(ccipX, ccipZ)

	arc := make([]CCIPPoint, 15)
	for i := 0; i < 15; i++ {
		frac := float64(i) / 14.0
		ti := tImpact * frac
		ax := req.X + bVx*ti
		ay := req.Y - 0.65 + bVy0*ti - 0.5*BombGravity*ti*ti
		if ay < ccipY+0.2 {
			ay = ccipY + 0.2
		}
		az := req.Z - 0.4 + bVz*ti
		arc[i] = CCIPPoint{X: ax, Y: ay, Z: az}
	}

	return CCIPResponse{
		Impact:        CCIPPoint{X: ccipX, Y: ccipY + 0.18, Z: ccipZ},
		TimeToImpact:  tImpact,
		TrajectoryArc: arc,
	}
}

type SectorSpawnPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type SectorBlueprint struct {
	Sector   int                `json:"sector"`
	Mode     string             `json:"mode"`
	Seed     int64              `json:"seed"`
	Bunkers  []SectorSpawnPoint `json:"bunkers"`
	Tanks    []SectorSpawnPoint `json:"tanks"`
	Infantry int                `json:"infantryCount"`
}

// GenerateSectorBlueprint deterministically lays out bunkers and armored columns for a canyon sector.
func GenerateSectorBlueprint(sector int, mode string, seed int64) SectorBlueprint {
	sec := clampInt(sector, 1, 999)
	m := NormalizeMode(mode)
	if seed == 0 {
		seed = int64(sec)*7919 + 1337
	}

	// Fast deterministic xorshift64* PRNG
	state := uint64(seed)
	if state == 0 {
		state = 0x9e3779b97f4a7c15
	}
	nextUnit := func() float64 {
		state ^= state >> 12
		state ^= state << 25
		state ^= state >> 27
		return float64((state*2685821657736338717)>>11) / (1 << 53)
	}

	sectorSpan := 145.0
	zStart := -float64(sec) * sectorSpan
	bunkerCount := 2 + clampInt(sec/2, 0, 3)
	tankCount := 3 + clampInt(sec/2, 0, 4)
	if m == "endless" {
		bunkerCount++
		tankCount++
	}

	bunkers := make([]SectorSpawnPoint, bunkerCount)
	for i := 0; i < bunkerCount; i++ {
		bx := (nextUnit()*2.0 - 1.0) * (PlayableHalfWidth - 6.0)
		bz := zStart - nextUnit()*sectorSpan
		bunkers[i] = SectorSpawnPoint{X: bx, Y: GroundHeightAt(bx, bz), Z: bz}
	}

	tanks := make([]SectorSpawnPoint, tankCount)
	for i := 0; i < tankCount; i++ {
		tx := (nextUnit()*2.0 - 1.0) * (PlayableHalfWidth - 5.0)
		tz := zStart - nextUnit()*sectorSpan
		tanks[i] = SectorSpawnPoint{X: tx, Y: GroundHeightAt(tx, tz), Z: tz}
	}

	return SectorBlueprint{
		Sector:   sec,
		Mode:     m,
		Seed:     seed,
		Bunkers:  bunkers,
		Tanks:    tanks,
		Infantry: 14 + clampInt(sec*3, 0, 24),
	}
}
