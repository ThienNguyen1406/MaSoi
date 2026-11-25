-- Role metadata from the Sheet's Main tab: "Độ khó" and "Loại hoạt động" (free text, '' = unknown).
ALTER TABLE roles ADD COLUMN difficulty TEXT NOT NULL DEFAULT '';
ALTER TABLE roles ADD COLUMN timing TEXT NOT NULL DEFAULT '';
