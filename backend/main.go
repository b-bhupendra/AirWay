package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"strconv"
	"sync"
	"syscall"
	"time"
)

type HealthResponse struct {
	Status        string   `json:"status"`
	Service       string   `json:"service"`
	GoVersion     string   `json:"goVersion"`
	NumCPU        int      `json:"numCPU"`
	UptimeSeconds float64  `json:"uptimeSeconds"`
	Timestamp     string   `json:"timestamp"`
	Capabilities  []string `json:"capabilities"`
}

type SortieTelemetry struct {
	Callsign         string `json:"callsign"`
	Mode             string `json:"mode"`
	Score            int    `json:"score"`
	Grade            string `json:"grade"`
	EnemiesKilled    int    `json:"enemiesKilled"`
	TanksDestroyed   int    `json:"tanksDestroyed"`
	BunkersDestroyed int    `json:"bunkersDestroyed"`
	ElapsedSeconds   int    `json:"elapsedSeconds"`
	RecordedAt       string `json:"recordedAt,omitempty"`
}

type SortieStatsResponse struct {
	TotalSorties          int               `json:"totalSorties"`
	HighestScore          int               `json:"highestScore"`
	TotalEnemiesKilled    int               `json:"totalEnemiesKilled"`
	TotalTanksDestroyed   int               `json:"totalTanksDestroyed"`
	TotalBunkersDestroyed int               `json:"totalBunkersDestroyed"`
	RecentSorties         []SortieTelemetry `json:"recentSorties"`
}

type TelemetryStore struct {
	mu            sync.RWMutex
	startedAt     time.Time
	totalSorties  int
	highestScore  int
	totalEnemies  int
	totalTanks    int
	totalBunkers  int
	recentSorties []SortieTelemetry
}

func NewTelemetryStore() *TelemetryStore {
	return &TelemetryStore{
		startedAt:     time.Now().UTC(),
		recentSorties: make([]SortieTelemetry, 0, 20),
	}
}

func (s *TelemetryStore) Record(entry SortieTelemetry) SortieTelemetry {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry.Callsign = SanitizeCallsign(entry.Callsign, "VIPER-1")
	entry.Mode = NormalizeMode(entry.Mode)
	entry.EnemiesKilled = clampInt(entry.EnemiesKilled, 0, 50000)
	entry.TanksDestroyed = clampInt(entry.TanksDestroyed, 0, 5000)
	entry.BunkersDestroyed = clampInt(entry.BunkersDestroyed, 0, 2000)
	entry.ElapsedSeconds = clampInt(entry.ElapsedSeconds, 0, 86400)
	if entry.RecordedAt == "" {
		entry.RecordedAt = time.Now().UTC().Format(time.RFC3339)
	}

	s.totalSorties++
	if entry.Score > s.highestScore {
		s.highestScore = entry.Score
	}
	s.totalEnemies += entry.EnemiesKilled
	s.totalTanks += entry.TanksDestroyed
	s.totalBunkers += entry.BunkersDestroyed

	s.recentSorties = append([]SortieTelemetry{entry}, s.recentSorties...)
	if len(s.recentSorties) > 20 {
		s.recentSorties = s.recentSorties[:20]
	}
	return entry
}

func (s *TelemetryStore) Stats() SortieStatsResponse {
	s.mu.RLock()
	defer s.mu.RUnlock()

	recentCopy := make([]SortieTelemetry, len(s.recentSorties))
	copy(recentCopy, s.recentSorties)

	return SortieStatsResponse{
		TotalSorties:          s.totalSorties,
		HighestScore:          s.highestScore,
		TotalEnemiesKilled:    s.totalEnemies,
		TotalTanksDestroyed:   s.totalTanks,
		TotalBunkersDestroyed: s.totalBunkers,
		RecentSorties:         recentCopy,
	}
}

type BackendApp struct {
	telemetry   *TelemetryStore
	leaderboard *LeaderboardStore
}

func NewBackendApp() *BackendApp {
	return &BackendApp{
		telemetry:   NewTelemetryStore(),
		leaderboard: NewLeaderboardStore(),
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func newRouter(store *TelemetryStore) http.Handler {
	app := &BackendApp{
		telemetry:   store,
		leaderboard: NewLeaderboardStore(),
	}
	return newAppRouter(app)
}

func newAppRouter(app *BackendApp) http.Handler {
	mux := http.NewServeMux()

	// Health & runtime capability probe
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, HealthResponse{
			Status:        "ok",
			Service:       "airway-go-backend",
			GoVersion:     runtime.Version(),
			NumCPU:        runtime.NumCPU(),
			UptimeSeconds: time.Since(app.telemetry.startedAt).Seconds(),
			Timestamp:     time.Now().UTC().Format(time.RFC3339),
			Capabilities: []string{
				"scoring-engine",
				"leaderboard-binary-rank",
				"terrain-chunk-binary",
				"ccip-ballistics",
				"sector-blueprints",
				"gzip-pooled",
			},
		})
	})

	// Sortie telemetry & aggregate stats
	mux.HandleFunc("GET /api/sortie/stats", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.telemetry.Stats())
	})

	mux.HandleFunc("POST /api/sortie/telemetry", func(w http.ResponseWriter, r *http.Request) {
		var entry SortieTelemetry
		if err := decodeJSONBody(w, r, &entry); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON payload"})
			return
		}
		if entry.Score < 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "score must be non-negative"})
			return
		}
		recorded := app.telemetry.Record(entry)
		writeJSON(w, http.StatusCreated, recorded)
	})

	// Authoritative server-side scoring, grade, and rank evaluator
	mux.HandleFunc("POST /api/sortie/evaluate", func(w http.ResponseWriter, r *http.Request) {
		var req SortieEvaluationRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid sortie evaluation payload"})
			return
		}
		res := EvaluateSortie(req)
		writeJSON(w, http.StatusOK, res)
	})

	// High-speed O(log N) concurrent leaderboard & career ranking endpoints
	mux.HandleFunc("GET /api/leaderboard", func(w http.ResponseWriter, r *http.Request) {
		mode := NormalizeMode(r.URL.Query().Get("mode"))
		limit := 50
		if rawLimit := r.URL.Query().Get("limit"); rawLimit != "" {
			if parsed, err := strconv.Atoi(rawLimit); err == nil {
				limit = parsed
			}
		}
		entries := app.leaderboard.Top(mode, limit)
		writeJSON(w, http.StatusOK, map[string]any{
			"mode":    mode,
			"entries": entries,
		})
	})

	mux.HandleFunc("POST /api/leaderboard/submit", func(w http.ResponseWriter, r *http.Request) {
		var req LeaderboardSubmitRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid leaderboard submission"})
			return
		}
		res, err := app.leaderboard.Submit(req)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		// Automatically mirror verified sortie into rolling telemetry stats
		app.telemetry.Record(SortieTelemetry{
			Callsign:         res.Evaluation.Callsign,
			Mode:             res.Evaluation.Mode,
			Score:            res.Evaluation.FinalScore,
			Grade:            res.Evaluation.Grade,
			EnemiesKilled:    clampInt(req.EnemiesKilled, 0, 50000),
			TanksDestroyed:   clampInt(req.TanksDestroyed, 0, 5000),
			BunkersDestroyed: clampInt(req.BunkersDestroyed, 0, 2000),
			ElapsedSeconds:   clampInt(req.ElapsedSeconds, 0, 86400),
		})
		writeJSON(w, http.StatusCreated, res)
	})

	mux.HandleFunc("POST /api/leaderboard/standing", func(w http.ResponseWriter, r *http.Request) {
		var req StandingRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid standing request"})
			return
		}
		standing := app.leaderboard.Standing(req.Mode, req.Score, false)
		writeJSON(w, http.StatusOK, standing)
	})

	mux.HandleFunc("GET /api/pilot/profile", func(w http.ResponseWriter, r *http.Request) {
		uid := r.URL.Query().Get("uid")
		prof, found := app.leaderboard.GetProfile(uid)
		if !found {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "pilot profile not found"})
			return
		}
		writeJSON(w, http.StatusOK, prof)
	})

	mux.HandleFunc("POST /api/pilot/callsign", func(w http.ResponseWriter, r *http.Request) {
		var req CallsignUpdateRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid callsign payload"})
			return
		}
		prof, err := app.leaderboard.UpdateCallsign(req.UID, req.Callsign)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, prof)
	})

	// High-throughput procedural desert canyon terrain chunk endpoint (pooled binary Float32 stream)
	mux.HandleFunc("GET /api/terrain/chunk", func(w http.ResponseWriter, r *http.Request) {
		zCenter := 0.0
		if rawZ := r.URL.Query().Get("zCenter"); rawZ != "" {
			parsed, err := strconv.ParseFloat(rawZ, 64)
			if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) || math.Abs(parsed) > 1e7 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid zCenter coordinate"})
				return
			}
			zCenter = parsed
		}

		bufPtr := chunkBufPool.Get().(*[]byte)
		defer chunkBufPool.Put(bufPtr)

		n := BuildCanyonChunkBinary(zCenter, *bufPtr)
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Cache-Control", "public, max-age=3600, immutable")
		w.Header().Set("ETag", fmt.Sprintf(`"chunk-%.2f"`, zCenter))
		w.Header().Set("X-Vertex-Count", strconv.Itoa(ChunkVertexCount))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write((*bufPtr)[:n])
	})

	// Parabolic CCIP bomb trajectory solver
	mux.HandleFunc("POST /api/ballistics/ccip", func(w http.ResponseWriter, r *http.Request) {
		var req CCIPRequest
		if err := decodeJSONBody(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid CCIP request"})
			return
		}
		writeJSON(w, http.StatusOK, SolveCCIPBallistics(req))
	})

	// Deterministic canyon sector wave & bunker layout generator
	mux.HandleFunc("GET /api/mission/sector", func(w http.ResponseWriter, r *http.Request) {
		sector := 1
		if raw := r.URL.Query().Get("sector"); raw != "" {
			if parsed, err := strconv.Atoi(raw); err == nil {
				sector = parsed
			}
		}
		mode := NormalizeMode(r.URL.Query().Get("mode"))
		var seed int64
		if rawSeed := r.URL.Query().Get("seed"); rawSeed != "" {
			if parsed, err := strconv.ParseInt(rawSeed, 10, 64); err == nil {
				seed = parsed
			}
		}
		w.Header().Set("Cache-Control", "public, max-age=3600")
		writeJSON(w, http.StatusOK, GenerateSectorBlueprint(sector, mode, seed))
	})

	return withSecureHeadersAndCORS(withGzip(mux))
}

func main() {
	port := os.Getenv("GO_PORT")
	if port == "" {
		port = os.Getenv("PORT")
	}
	if port == "" {
		port = "8081"
	}

	app := NewBackendApp()
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           newAppRouter(app),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MB
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Printf("AirWay Go engine listening on http://localhost:%s (%d CPUs)", port, runtime.NumCPU())
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server failed: %v", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
