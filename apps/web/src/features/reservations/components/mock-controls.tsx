"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  mockControlsEnabled,
  setMockScenario,
  type MockScenario,
} from "@/services/mocks/state";
export function MockControls() {
  const [value, setValue] = useState<MockScenario>("NONE");
  const [armed, setArmed] = useState(false);
  if (!mockControlsEnabled) return null;
  return (
    <details className="mock-controls">
      <summary>Development simulation controls</summary>
      <p>
        Arm a one-time failure for the next reservation or confirmation request.
        This local demo does not simulate database locking or secure multi-user
        concurrency.
      </p>
      <label htmlFor="mock-scenario">Scenario</label>
      <select
        id="mock-scenario"
        value={value}
        onChange={(e) => {
          setValue(e.target.value as MockScenario);
          setArmed(false);
        }}
      >
        <option value="NONE">Normal booking</option>
        <option value="SEAT_UNAVAILABLE">Seat unavailable (reserve)</option>
        <option value="RESERVATION_EXPIRED">Expired reservation</option>
        <option value="NETWORK_ERROR">Network error</option>
        <option value="INVALID_REQUEST">Invalid request</option>
        <option value="DUPLICATE_CONFIRMATION">
          Duplicate confirmation (checkout)
        </option>
      </select>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setMockScenario(value);
          setArmed(true);
        }}
      >
        Arm next request
      </Button>
      {armed && (
        <span role="status">
          Scenario armed: {value.toLowerCase().replaceAll("_", " ")}
        </span>
      )}
    </details>
  );
}
