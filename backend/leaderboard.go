package main

import (
	"errors"
	"sort"
	"sync"
	"time"
)

type LeaderboardEntry struct {
	UID              string `json:"uid"`
	Callsign         string `json:"callsign"`
	Mode             string `json:"mode"`
	Score            int    `json:"score"`
	Grade            string `json:"grade"`
	BunkersDestroyed int    `json:"bunkersDestroyed"`
	TanksDestroyed   int    `json:"tanksDestroyed"`
	EnemiesKilled    int    `json:"enemiesKilled"`
	GrazeCount       int    `json:"grazeCount"`
	MaxCombo         int    `json:"maxCombo"`
	SectorsCleared   int    `json:"sectorsCleared"`
	UpdatedAtMs      int64  `json:"updatedAtMs"`
}

type PilotProfile struct {
	UID                   string `json:"uid"`
	Callsign              string `json:"callsign"`
	TotalSorties          int    `json:"totalSorties"`
	TotalBunkersDestroyed int    `json:"totalBunkersDestroyed"`
	TotalBombsDropped     int    `json:"totalBombsDropped"`
	BestScore             int    `json:"bestScore"`
	RankTitle             string `json:"rankTitle"`
}

type GlobalStanding struct {
	Rank           int  `json:"rank"`
	TotalPlayers   int  `json:"totalPlayers"`
	TopPercentile  int  `json:"topPercentile"`
	IsPersonalBest bool `json:"isPersonalBest"`
	Submitted      bool `json:"submitted"`
}

type LeaderboardSubmitRequest struct {
	UID string `json:"uid"`
	SortieEvaluationRequest
}

type LeaderboardSubmitResponse struct {
	Evaluation SortieEvaluationResponse `json:"evaluation"`
	Standing   GlobalStanding           `json:"standing"`
	Profile    PilotProfile             `json:"profile"`
}

type StandingRequest struct {
	Mode  string `json:"mode"`
	Score int    `json:"score"`
}

type CallsignUpdateRequest struct {
	UID      string `json:"uid"`
	Callsign string `json:"callsign"`
}

// LeaderboardStore maintains O(log N) binary-searchable sorted standings and career profiles under RWMutex.
type LeaderboardStore struct {
	mu       sync.RWMutex
	boards   map[string][]LeaderboardEntry
	byUID    map[string]map[string]int
	profiles map[string]PilotProfile
}

func NewLeaderboardStore() *LeaderboardStore {
	return &LeaderboardStore{
		boards: map[string][]LeaderboardEntry{
			"sortie":  make([]LeaderboardEntry, 0, 128),
			"endless": make([]LeaderboardEntry, 0, 128),
		},
		byUID: map[string]map[string]int{
			"sortie":  make(map[string]int, 128),
			"endless": make(map[string]int, 128),
		},
		profiles: make(map[string]PilotProfile, 128),
	}
}

func (ls *LeaderboardStore) reindexLocked(mode string) {
	board := ls.boards[mode]
	sort.Slice(board, func(i, j int) bool {
		if board[i].Score != board[j].Score {
			return board[i].Score > board[j].Score
		}
		if board[i].UpdatedAtMs != board[j].UpdatedAtMs {
			return board[i].UpdatedAtMs < board[j].UpdatedAtMs
		}
		return board[i].UID < board[j].UID
	})
	idxMap := ls.byUID[mode]
	clear(idxMap)
	for i, e := range board {
		idxMap[e.UID] = i
	}
	ls.boards[mode] = board
}

// Top returns the top N entries for a mode with zero sorting cost on read.
func (ls *LeaderboardStore) Top(mode string, limit int) []LeaderboardEntry {
	m := NormalizeMode(mode)
	limit = clampInt(limit, 1, 100)

	ls.mu.RLock()
	defer ls.mu.RUnlock()

	board := ls.boards[m]
	if len(board) == 0 {
		return []LeaderboardEntry{}
	}
	n := limit
	if n > len(board) {
		n = len(board)
	}
	out := make([]LeaderboardEntry, n)
	copy(out, board[:n])
	return out
}

// Standing computes exact rank and top percentile in O(log N) via binary search.
func (ls *LeaderboardStore) Standing(mode string, score int, submitted bool) GlobalStanding {
	m := NormalizeMode(mode)
	rounded := clampInt(score, MinClampedScore, MaxClampedScore)

	ls.mu.RLock()
	defer ls.mu.RUnlock()

	return ls.standingLocked(m, rounded, submitted, false)
}

func (ls *LeaderboardStore) standingLocked(mode string, score int, submitted bool, isPB bool) GlobalStanding {
	board := ls.boards[mode]
	// Count strictly higher scores in O(log N) since board is sorted descending by Score.
	higherCount := sort.Search(len(board), func(i int) bool {
		return board[i].Score <= score
	})

	totalPlayers := len(board)
	if !submitted {
		totalPlayers++
	}
	if totalPlayers < 1 {
		totalPlayers = 1
	}
	rank := higherCount + 1
	denom := totalPlayers
	if rank > denom {
		denom = rank
	}
	pct := int(float64(rank)/float64(denom)*100.0 + 0.5)
	pct = clampInt(pct, 1, 100)

	return GlobalStanding{
		Rank:           rank,
		TotalPlayers:   totalPlayers,
		TopPercentile:  pct,
		IsPersonalBest: isPB,
		Submitted:      submitted,
	}
}

func (ls *LeaderboardStore) Submit(req LeaderboardSubmitRequest) (LeaderboardSubmitResponse, error) {
	uid, ok := SanitizeUID(req.UID)
	if !ok {
		return LeaderboardSubmitResponse{}, errors.New("valid pilot uid is required")
	}

	eval := EvaluateSortie(req.SortieEvaluationRequest)
	nowMs := time.Now().UTC().UnixMilli()

	ls.mu.Lock()
	defer ls.mu.Unlock()

	board := ls.boards[eval.Mode]
	idxMap := ls.byUID[eval.Mode]
	isPB := true

	entry := LeaderboardEntry{
		UID:              uid,
		Callsign:         eval.Callsign,
		Mode:             eval.Mode,
		Score:            eval.FinalScore,
		Grade:            eval.Grade,
		BunkersDestroyed: clampInt(req.BunkersDestroyed, 0, 2000),
		TanksDestroyed:   clampInt(req.TanksDestroyed, 0, 5000),
		EnemiesKilled:    clampInt(req.EnemiesKilled, 0, 50000),
		GrazeCount:       clampInt(req.GrazeCount, 0, 100000),
		MaxCombo:         clampInt(req.MaxCombo, 0, 50000),
		SectorsCleared:   clampInt(req.SectorsCleared, 0, 1000),
		UpdatedAtMs:      nowMs,
	}

	if existingIdx, exists := idxMap[uid]; exists {
		prev := board[existingIdx]
		if entry.Score >= prev.Score {
			board[existingIdx] = entry
			ls.boards[eval.Mode] = board
			ls.reindexLocked(eval.Mode)
		} else {
			isPB = false
			if prev.Callsign != eval.Callsign {
				board[existingIdx].Callsign = eval.Callsign
				board[existingIdx].UpdatedAtMs = nowMs
			}
		}
	} else {
		ls.boards[eval.Mode] = append(board, entry)
		ls.reindexLocked(eval.Mode)
	}

	// Update career pilot profile
	prof, exists := ls.profiles[uid]
	if !exists {
		prof = PilotProfile{
			UID:                   uid,
			Callsign:              eval.Callsign,
			TotalSorties:          1,
			TotalBunkersDestroyed: entry.BunkersDestroyed,
			TotalBombsDropped:     clampInt(req.BombsDropped, 0, 5000),
			BestScore:             eval.FinalScore,
			RankTitle:             ComputePilotRankTitle(eval.FinalScore, entry.BunkersDestroyed),
		}
	} else {
		prof.Callsign = eval.Callsign
		prof.TotalSorties++
		prof.TotalBunkersDestroyed += entry.BunkersDestroyed
		prof.TotalBombsDropped += clampInt(req.BombsDropped, 0, 5000)
		if eval.FinalScore > prof.BestScore {
			prof.BestScore = eval.FinalScore
		}
		prof.RankTitle = ComputePilotRankTitle(prof.BestScore, prof.TotalBunkersDestroyed)
	}
	ls.profiles[uid] = prof

	standing := ls.standingLocked(eval.Mode, eval.FinalScore, true, isPB)
	return LeaderboardSubmitResponse{
		Evaluation: eval,
		Standing:   standing,
		Profile:    prof,
	}, nil
}

func (ls *LeaderboardStore) GetProfile(uid string) (PilotProfile, bool) {
	cleanUID, ok := SanitizeUID(uid)
	if !ok {
		return PilotProfile{}, false
	}
	ls.mu.RLock()
	defer ls.mu.RUnlock()
	prof, exists := ls.profiles[cleanUID]
	return prof, exists
}

func (ls *LeaderboardStore) UpdateCallsign(uid, rawCallsign string) (PilotProfile, error) {
	cleanUID, ok := SanitizeUID(uid)
	if !ok {
		return PilotProfile{}, errors.New("valid pilot uid is required")
	}
	callsign := SanitizeCallsign(rawCallsign, "WARTHOG")
	nowMs := time.Now().UTC().UnixMilli()

	ls.mu.Lock()
	defer ls.mu.Unlock()

	prof, exists := ls.profiles[cleanUID]
	if !exists {
		prof = PilotProfile{
			UID:       cleanUID,
			Callsign:  callsign,
			RankTitle: "Flight Cadet",
		}
	} else {
		prof.Callsign = callsign
	}
	ls.profiles[cleanUID] = prof

	for _, mode := range []string{"sortie", "endless"} {
		if idx, found := ls.byUID[mode][cleanUID]; found {
			ls.boards[mode][idx].Callsign = callsign
			ls.boards[mode][idx].UpdatedAtMs = nowMs
		}
	}
	return prof, nil
}
