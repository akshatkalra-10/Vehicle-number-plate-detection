"""
Simple IoU-based Multi-Object Tracker (SORT-inspired)
Tracks vehicles across video frames to reduce duplicate plate detections.
No external dependencies required - uses pure numpy.
"""

import numpy as np
from collections import OrderedDict


def compute_iou(box_a, box_b):
    """Compute Intersection over Union between two boxes [x1, y1, x2, y2]."""
    x1 = max(box_a[0], box_b[0])
    y1 = max(box_a[1], box_b[1])
    x2 = min(box_a[2], box_b[2])
    y2 = min(box_a[3], box_b[3])

    inter_area = max(0, x2 - x1) * max(0, y2 - y1)
    area_a = (box_a[2] - box_a[0]) * (box_a[3] - box_a[1])
    area_b = (box_b[2] - box_b[0]) * (box_b[3] - box_b[1])
    union_area = area_a + area_b - inter_area

    if union_area == 0:
        return 0.0
    return inter_area / union_area


class Track:
    """Represents a single tracked object."""

    def __init__(self, track_id, bbox, plate_text="", confidence=0.0, ocr_confidence=0.0):
        self.track_id = track_id
        self.bbox = list(bbox)
        self.plate_text = plate_text
        self.confidence = confidence
        self.ocr_confidence = ocr_confidence
        self.age = 0           # frames since last update
        self.hits = 1          # total number of matches
        self.plate_votes = {}  # plate_text -> count (for voting)
        if plate_text:
            self.plate_votes[plate_text] = 1

    def update(self, bbox, plate_text="", confidence=0.0, ocr_confidence=0.0):
        """Update track with new detection."""
        self.bbox = list(bbox)
        self.age = 0
        self.hits += 1
        if confidence > self.confidence:
            self.confidence = confidence
        if ocr_confidence > self.ocr_confidence:
            self.ocr_confidence = ocr_confidence
        if plate_text:
            self.plate_votes[plate_text] = self.plate_votes.get(plate_text, 0) + 1
            # Use the most voted plate text
            self.plate_text = max(self.plate_votes, key=self.plate_votes.get)

    def predict(self):
        """Simple prediction: just increment age, keep same bbox."""
        self.age += 1

    def to_dict(self):
        return {
            "track_id": self.track_id,
            "bbox": self.bbox,
            "text": self.plate_text,
            "confidence": self.confidence,
            "ocr_confidence": self.ocr_confidence,
            "hits": self.hits,
            "age": self.age,
        }


class VehicleTracker:
    """
    IoU-based multi-object tracker (simplified SORT).

    Matches detections to existing tracks using IoU.
    Uses greedy assignment (no Hungarian algorithm needed for typical plate counts).
    Maintains track IDs across frames to deduplicate detections.
    """

    def __init__(self, iou_threshold=0.25, max_age=30, min_hits=2):
        """
        Args:
            iou_threshold: Minimum IoU to consider a match
            max_age: Max frames to keep a track alive without matches
            min_hits: Minimum matches before a track is considered confirmed
        """
        self.iou_threshold = iou_threshold
        self.max_age = max_age
        self.min_hits = min_hits
        self.tracks = OrderedDict()
        self.next_id = 1
        self.frame_count = 0

    def update(self, detections):
        """
        Update tracker with new frame detections.

        Args:
            detections: list of dicts with keys:
                - bbox: [x1, y1, x2, y2]
                - text: str (plate text)
                - confidence: float (YOLO confidence)
                - ocr_confidence: float (OCR confidence)

        Returns:
            list of track dicts with track_id assigned
        """
        self.frame_count += 1

        if not detections:
            # No detections: age all tracks
            to_remove = []
            for tid, track in self.tracks.items():
                track.predict()
                if track.age > self.max_age:
                    to_remove.append(tid)
            for tid in to_remove:
                del self.tracks[tid]
            return self._get_active_tracks()

        # Build cost matrix (IoU between each detection and each track)
        track_ids = list(self.tracks.keys())
        det_count = len(detections)
        track_count = len(track_ids)

        matched_dets = set()
        matched_tracks = set()

        if track_count > 0:
            # Compute IoU matrix
            iou_matrix = np.zeros((det_count, track_count))
            for d_idx, det in enumerate(detections):
                for t_idx, tid in enumerate(track_ids):
                    iou_matrix[d_idx, t_idx] = compute_iou(
                        det["bbox"], self.tracks[tid].bbox
                    )

            # Greedy matching: pick highest IoU pairs first
            while True:
                if iou_matrix.size == 0:
                    break
                max_iou = iou_matrix.max()
                if max_iou < self.iou_threshold:
                    break
                d_idx, t_idx = np.unravel_index(iou_matrix.argmax(), iou_matrix.shape)
                d_idx, t_idx = int(d_idx), int(t_idx)

                # Match found
                tid = track_ids[t_idx]
                det = detections[d_idx]
                self.tracks[tid].update(
                    det["bbox"],
                    det.get("text", ""),
                    det.get("confidence", 0),
                    det.get("ocr_confidence", 0),
                )
                matched_dets.add(d_idx)
                matched_tracks.add(t_idx)

                # Remove matched row and column from consideration
                iou_matrix[d_idx, :] = 0
                iou_matrix[:, t_idx] = 0

        # Create new tracks for unmatched detections
        for d_idx, det in enumerate(detections):
            if d_idx not in matched_dets:
                track = Track(
                    self.next_id,
                    det["bbox"],
                    det.get("text", ""),
                    det.get("confidence", 0),
                    det.get("ocr_confidence", 0),
                )
                self.tracks[self.next_id] = track
                self.next_id += 1

        # Age unmatched tracks and remove old ones
        to_remove = []
        for t_idx, tid in enumerate(track_ids):
            if t_idx not in matched_tracks:
                self.tracks[tid].predict()
                if self.tracks[tid].age > self.max_age:
                    to_remove.append(tid)
        for tid in to_remove:
            del self.tracks[tid]

        return self._get_active_tracks()

    def _get_active_tracks(self):
        """Return tracks that have been confirmed (enough hits)."""
        results = []
        for tid, track in self.tracks.items():
            if track.hits >= self.min_hits or track.age == 0:
                results.append(track.to_dict())
        return results

    def get_unique_plates(self):
        """Get deduplicated plate texts from all confirmed tracks."""
        plates = {}
        for tid, track in self.tracks.items():
            if track.plate_text and track.hits >= self.min_hits:
                if track.plate_text not in plates or track.confidence > plates[track.plate_text]["confidence"]:
                    plates[track.plate_text] = {
                        "text": track.plate_text,
                        "confidence": track.confidence,
                        "ocr_confidence": track.ocr_confidence,
                        "track_id": track.track_id,
                        "hits": track.hits,
                    }
        return list(plates.values())

    def reset(self):
        """Reset tracker state."""
        self.tracks.clear()
        self.next_id = 1
        self.frame_count = 0
