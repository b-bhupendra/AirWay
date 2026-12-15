package main

import (
	"math"
	"strings"
	"unicode"
)

// Authoritative scoring constants matching src/game/types.ts.
const (
	ScoreEnemyKilled       = 5
	ScoreTankDestroyed     = 50
	ScoreBunkerDestroyed   = 150
	ScoreBombDirectHit     = 40
	ScoreEnemyByFriendly   = 10
	ScoreGrazeBonus        = 15
	ScoreBulletCancel      = 25
	ScoreFriendlyFire      = -500
	ScoreBulletFired       = -1
	ScoreTimePerSecond     = -10
	ScoreSurvivingFriendly = 500

	MinClampedScore = -50000
	MaxClampedScore = 5000000
)

type SortieEvaluationRequest struct {
	Callsign            string `json:"callsign"`
	Mode                string `json:"mode"`
	Outcome             string `json:"outcome"`
	EnemiesKilled       int    `json:"enemiesKilled"`
	TanksDestroyed      int    `json:"tanksDestroyed"`
	BunkersDestroyed    int    `json:"bunkersDestroyed"`
	BombsDropped        int    `json:"bombsDropped"`
	BombDirectHits      int    `json:"bombDirectHits"`
	EnemyByFriendly     int    `json:"enemyByFriendly"`
	GrazeCount          int    `json:"grazeCount"`
	BulletsCanceled     int    `json:"bulletsCanceled"`
	MaxCombo            int    `json:"maxCombo"`
	FriendlyFireCount   int    `json:"friendlyFireCount"`
	BulletsFired        int    `json:"bulletsFired"`
	ElapsedSeconds      int    `json:"elapsedSeconds"`
	SurvivingFriendlies int    `json:"survivingFriendlies"`
	SectorsCleared      int    `json:"sectorsCleared"`
}

type SortieEvaluationResponse struct {
	Callsign       string `json:"callsign"`
	Mode           string `json:"mode"`
	CombatScore    int    `json:"combatScore"`
	SurvivingBonus int    `json:"survivingBonus"`
	FinalScore     int    `json:"finalScore"`
	Grade          string `json:"grade"`
	RankTitle      string `json:"rankTitle"`
	Verified       bool   `json:"verified"`
}

// SanitizeCallsign strips unsafe characters, collapses spaces, and bounds length to 2..20.
func SanitizeCallsign(raw, fallback string) string {
	var b strings.Builder
	b.Grow(len(raw))
	lastSpace := false

	for _, r := range raw {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
			lastSpace = false
		} else if unicode.IsSpace(r) {
			if !lastSpace && b.Len() > 0 {
				b.WriteByte(' ')
				lastSpace = true
			}
		}
	}

	cleaned := strings.TrimSpace(b.String())
	if len(cleaned) > 20 {
		cleaned = strings.TrimSpace(cleaned[:20])
	}
	if len(cleaned) >= 2 {
		return cleaned
	}
	if fallback != "" {
		return fallback
	}
	return "WARTHOG"
}

// SanitizeUID validates that a user identifier contains safe ASCII token characters (3..64 chars).
func SanitizeUID(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) < 3 || len(trimmed) > 64 {
		return "", false
	}
	for i := 0; i < len(trimmed); i++ {
		c := trimmed[i]
		valid := (c >= 'a' && c <= 'z') ||
			(c >= 'A' && c <= 'Z') ||
			(c >= '0' && c <= '9') ||
			c == '_' || c == '-' || c == ':'
		if !valid {
			return "", false
		}
	}
	return trimmed, true
}

func NormalizeMode(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "endless") {
		return "endless"
	}
	return "sortie"
}

func NormalizeOutcome(raw string) string {
	switch strings.TrimSpace(raw) {
	case "MISSION_COMPLETE", "SQUADS_LOST", "AIRCRAFT_DESTROYED", "SORTIE_ABORTED":
		return strings.TrimSpace(raw)
	default:
		return "SORTIE_ABORTED"
	}
}

func clampInt(v, minVal, maxVal int) int {
	if v < minVal {
		return minVal
	}
	if v > maxVal {
		return maxVal
	}
	return v
}

// ComputeMissionGrade matches src/game/ranking.ts grading thresholds authoritatively.
func ComputeMissionGrade(score int, outcome string, friendlyFireCount int, bunkersDestroyed int) string {
	if outcome == "AIRCRAFT_DESTROYED" && score < 5000 {
		return "C"
	}
	if score >= 16500 && friendlyFireCount == 0 && bunkersDestroyed >= 6 {
		return "S+"
	}
	if score >= 12000 && friendlyFireCount <= 1 {
		return "S"
	}
	if score >= 8000 {
		return "A"
	}
	if score >= 4000 {
		return "B"
	}
	return "C"
}

// ComputePilotRankTitle matches src/game/ranking.ts career progression titles.
func ComputePilotRankTitle(bestScore int, totalBunkers int) string {
	if bestScore >= 18000 || totalBunkers >= 50 {
		return "Supreme Wing Commander"
	}
	if bestScore >= 13500 || totalBunkers >= 30 {
		return "Canyon Legend"
	}
	if bestScore >= 9500 || totalBunkers >= 16 {
		return "Iron Ace"
	}
	if bestScore >= 6000 || totalBunkers >= 8 {
		return "Viper Wingman"
	}
	if bestScore >= 2500 || totalBunkers >= 3 {
		return "Strike Pilot"
	}
	return "Flight Cadet"
}

// EvaluateSortie recomputes combat score, survival bonus, final score, grade, and rank authoritatively.
func EvaluateSortie(req SortieEvaluationRequest) SortieEvaluationResponse {
	mode := NormalizeMode(req.Mode)
	outcome := NormalizeOutcome(req.Outcome)
	callsign := SanitizeCallsign(req.Callsign, "VIPER-1")

	enemies := clampInt(req.EnemiesKilled, 0, 50000)
	tanks := clampInt(req.TanksDestroyed, 0, 5000)
	bunkers := clampInt(req.BunkersDestroyed, 0, 2000)
	bombDirectHits := clampInt(req.BombDirectHits, 0, 5000)
	enemyByFriendly := clampInt(req.EnemyByFriendly, 0, 50000)
	graze := clampInt(req.GrazeCount, 0, 100000)
	bulletsCanceled := clampInt(req.BulletsCanceled, 0, 200000)
	friendlyFire := clampInt(req.FriendlyFireCount, 0, 1000)
	bulletsFired := clampInt(req.BulletsFired, 0, 500000)
	elapsed := clampInt(req.ElapsedSeconds, 0, 86400)
	surviving := clampInt(req.SurvivingFriendlies, 0, 200)

	combatScore := enemies*ScoreEnemyKilled +
		tanks*ScoreTankDestroyed +
		bunkers*ScoreBunkerDestroyed +
		bombDirectHits*ScoreBombDirectHit +
		enemyByFriendly*ScoreEnemyByFriendly +
		graze*ScoreGrazeBonus +
		bulletsCanceled*ScoreBulletCancel +
		friendlyFire*ScoreFriendlyFire +
		bulletsFired*ScoreBulletFired +
		elapsed*ScoreTimePerSecond

	survivingBonus := surviving * ScoreSurvivingFriendly
	rawFinal := combatScore + survivingBonus
	finalScore := clampInt(rawFinal, MinClampedScore, MaxClampedScore)

	grade := ComputeMissionGrade(finalScore, outcome, friendlyFire, bunkers)
	rankTitle := ComputePilotRankTitle(finalScore, bunkers)

	return SortieEvaluationResponse{
		Callsign:       callsign,
		Mode:           mode,
		CombatScore:    combatScore,
		SurvivingBonus: survivingBonus,
		FinalScore:     finalScore,
		Grade:          grade,
		RankTitle:      rankTitle,
		Verified:       !math.IsNaN(float64(finalScore)),
	}
}
