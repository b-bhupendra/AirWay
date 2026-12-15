package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"runtime"
	"sync"
	"time"
)

type HealthResponse struct {
	Status        string  `json:"status"`
	Service       string  `json:"service"`
	GoVersion     string  `json:"goVersion"`
	UptimeSeconds float64 `json:"uptimeSeconds"`
	Timestamp     string  `json:"timestamp"`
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

	if entry.Callsign == "" {
		entry.Callsign = "VIPER-1"
	}
	if entry.Mode == "" {
		entry.Mode = "sortie"
	}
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

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func newRouter(store *TelemetryStore) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, HealthResponse{
			Status:        "ok",
			Service:       "airway-go-backend",
			GoVersion:     runtime.Version(),
			UptimeSeconds: time.Since(store.startedAt).Seconds(),
			Timestamp:     time.Now().UTC().Format(time.RFC3339),
		})
	})

	mux.HandleFunc("GET /api/sortie/stats", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, store.Stats())
	})

	mux.HandleFunc("POST /api/sortie/telemetry", func(w http.ResponseWriter, r *http.Request) {
		var entry SortieTelemetry
		if err := json.NewDecoder(r.Body).Decode(&entry); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON payload"})
			return
		}
		if entry.Score < 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "score must be non-negative"})
			return
		}
		recorded := store.Record(entry)
		writeJSON(w, http.StatusCreated, recorded)
	})

	return withCORS(mux)
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = os.Getenv("GO_PORT")
	}
	if port == "" {
		port = "8080"
	}

	store := NewTelemetryStore()
	addr := ":" + port
	log.Printf("AirWay Go backend listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, newRouter(store)); err != nil {
		log.Fatalf("server failed: %v", err)
	}
}
