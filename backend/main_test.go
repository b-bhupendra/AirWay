package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthEndpoint(t *testing.T) {
	store := NewTelemetryStore()
	router := newRouter(store)

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var resp HealthResponse
	if err := json.NewDecoder(rec.Body).Decode(&resp); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if resp.Status != "ok" || resp.Service != "airway-go-backend" {
		t.Fatalf("unexpected health response: %+v", resp)
	}
}

func TestSortieTelemetryAndStats(t *testing.T) {
	store := NewTelemetryStore()
	router := newRouter(store)

	payload := SortieTelemetry{
		Callsign:         "WARTHOG-1",
		Mode:             "sortie",
		Score:            14500,
		Grade:            "S",
		EnemiesKilled:    42,
		TanksDestroyed:   6,
		BunkersDestroyed: 3,
		ElapsedSeconds:   185,
	}
	body, _ := json.Marshal(payload)

	postReq := httptest.NewRequest(http.MethodPost, "/api/sortie/telemetry", bytes.NewReader(body))
	postReq.Header.Set("Content-Type", "application/json")
	postRec := httptest.NewRecorder()
	router.ServeHTTP(postRec, postReq)

	if postRec.Code != http.StatusCreated {
		t.Fatalf("expected status 201, got %d", postRec.Code)
	}

	statsReq := httptest.NewRequest(http.MethodGet, "/api/sortie/stats", nil)
	statsRec := httptest.NewRecorder()
	router.ServeHTTP(statsRec, statsReq)

	if statsRec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", statsRec.Code)
	}

	var stats SortieStatsResponse
	if err := json.NewDecoder(statsRec.Body).Decode(&stats); err != nil {
		t.Fatalf("failed to decode stats response: %v", err)
	}
	if stats.TotalSorties != 1 || stats.HighestScore != 14500 || stats.TotalTanksDestroyed != 6 {
		t.Fatalf("unexpected stats: %+v", stats)
	}
	if len(stats.RecentSorties) != 1 || stats.RecentSorties[0].Callsign != "WARTHOG-1" {
		t.Fatalf("unexpected recent sorties: %+v", stats.RecentSorties)
	}
}

func TestTelemetryRejectsNegativeScore(t *testing.T) {
	store := NewTelemetryStore()
	router := newRouter(store)

	req := httptest.NewRequest(http.MethodPost, "/api/sortie/telemetry", bytes.NewBufferString(`{"score":-10}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", rec.Code)
	}
}
