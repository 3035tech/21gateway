package whitelabel

import (
	"bytes"
	"context"
	"encoding/json"
	apperrors "github.com/21mobile/sms-gateway/internal/errors"
	"github.com/jarcoal/httpmock"
	"log/slog"
	"net/http"
	"strings"
	"testing"
)

func TestBatchHTTPExchangeDiagnosticLogsPayloadsAndEndpointWithoutToken(t *testing.T) {
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	const responseBody = `{"total_items":1,"success":[{"position":0,"message_id":"550e8400-e29b-41d4-a716-446655440001","index":"1"}],"errors":[]}`
	transport := httpmock.NewMockTransport()
	transport.RegisterResponder(http.MethodPost, "https://provider.example/api/send/batch", httpmock.NewStringResponder(http.StatusMultiStatus, responseBody))
	client, err := NewWithTransport("https://provider.example", "private-token", transport)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	client.SetLogHTTPExchanges(true)
	input := BatchRequest{Type: MessageTypeSMS, Encoding: EncodingGSM7, Messages: []BatchMessage{{Message: "private-message", Destination: "5511999999999", Index: "1"}}}
	if _, err := client.ForToken("private-token").SendBatch(context.Background(), input); err != nil {
		t.Fatal(err)
	}
	var event map[string]any
	if err := json.Unmarshal([]byte(strings.TrimSpace(logs.String())), &event); err != nil {
		t.Fatal(err)
	}
	wantRequest, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	if event["msg"] != "Zoug HTTP exchange" || event["endpoint"] != "https://provider.example/api/send/batch" || event["http_status"] != float64(http.StatusMultiStatus) || event["request_payload"] != string(wantRequest) || event["response_payload"] != responseBody {
		t.Fatalf("batch exchange log missing details: %s", logs.String())
	}
	if strings.Contains(logs.String(), "private-token") {
		t.Fatalf("provider token leaked: %s", logs.String())
	}
}

func TestBatchResultsUsePositionAndPreserveUnknowns(t *testing.T) {
	transport := httpmock.NewMockTransport()
	transport.RegisterResponder("POST", "https://provider.example/api/send/batch", func(r *http.Request) (*http.Response, error) {
		if r.Header.Get(tokenHeader) != "account-token" {
			t.Fatal("wrong account token")
		}
		var body BatchRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Messages) != 3 {
			t.Fatal("wrong batch body")
		}
		return httpmock.NewJsonResponse(207, map[string]any{"total_items": 3, "success": []map[string]any{{"position": 2, "message_id": "550e8400-e29b-41d4-a716-446655440002", "index": "3"}}, "errors": []map[string]any{{"position": 0, "error": "destination_addr is required"}}})
	})
	client, err := NewWithTransport("https://provider.example", "unused-shared-token", transport)
	if err != nil {
		t.Fatal(err)
	}
	outcomes, err := client.ForToken("account-token").SendBatch(context.Background(), BatchRequest{Type: MessageTypeSMS, Encoding: EncodingGSM7, Messages: []BatchMessage{{Index: "1"}, {Index: "2"}, {Index: "3"}}})
	if err != nil || len(outcomes) != 3 || outcomes[0].ErrorCode != apperrors.CodeProviderRejected || outcomes[1].ErrorCode != apperrors.CodeUnknownOutcome || outcomes[2].MessageID == "" {
		t.Fatal("position mapping or unknown outcome lost")
	}
	if transport.GetTotalCallCount() != 1 {
		t.Fatal("batch retried")
	}
}
func TestDuplicateBatchUUIDDoesNotCreateTwoAcceptances(t *testing.T) {
	transport := httpmock.NewMockTransport()
	transport.RegisterResponder("POST", "https://provider.example/api/send/batch", httpmock.NewStringResponder(200, `{"success":[{"position":0,"message_id":"550e8400-e29b-41d4-a716-446655440001"},{"position":1,"message_id":"550e8400-e29b-41d4-a716-446655440001"}],"errors":[],"total_items":2}`))
	client, _ := NewWithTransport("https://provider.example", "token", transport)
	outcomes, err := client.SendBatch(context.Background(), BatchRequest{Messages: make([]BatchMessage, 2)})
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range outcomes {
		if v.MessageID != "" || v.ErrorCode != apperrors.CodeUnknownOutcome {
			t.Fatal("duplicate provider UUID accepted")
		}
	}
}
