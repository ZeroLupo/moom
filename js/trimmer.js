/**
 * Trimmer - Handles video timeline trimming UI with split/cut support
 * Supports head/tail trimming via handles and mid-video cuts via splits
 */
class Trimmer {
    constructor(videoElement, timelineElement) {
        this.video = videoElement;
        this.timeline = timelineElement;
        this.thumbnailsContainer = document.getElementById('timeline-thumbnails');
        this.playhead = document.getElementById('playhead');
        this.startHandle = document.getElementById('trim-start-handle');
        this.endHandle = document.getElementById('trim-end-handle');
        this.progressBar = document.getElementById('timeline-progress');

        this.duration = 10; // Default fallback
        this.trimStart = 0;
        this.trimEnd = 10;

        this.isDragging = null; // 'start', 'end', 'playhead', or null
        this.thumbnailCount = 10;

        // Split/cut state
        this.splits = [];              // Time values (seconds) of split points, sorted
        this.disabledSegments = new Set(); // Indices of disabled segments

        // Containers for split UI
        this.splitMarkersContainer = document.getElementById('split-markers');
        this.segmentOverlaysContainer = document.getElementById('segment-overlays');
        this.segmentBar = document.getElementById('segment-bar');

        // Callbacks
        this.onTrimChange = null;
        this.onSegmentsChange = null;

        this.init();
    }

    /**
     * Initialize the trimmer
     */
    init() {
        // Handle dragging
        this.startHandle.addEventListener('mousedown', (e) => this.startDrag(e, 'start'));
        this.endHandle.addEventListener('mousedown', (e) => this.startDrag(e, 'end'));
        this.timeline.addEventListener('mousedown', (e) => this.handleTimelineClick(e));

        document.addEventListener('mousemove', (e) => this.handleDrag(e));
        document.addEventListener('mouseup', () => this.stopDrag());

        // Video time update
        this.video.addEventListener('timeupdate', () => this.updatePlayhead());
        this.video.addEventListener('loadedmetadata', () => this.onVideoLoaded());
    }

    /**
     * Load a video blob for trimming
     * @param {Blob} blob - The video blob
     */
    loadVideo(blob) {
        this.blob = blob;
        const url = URL.createObjectURL(blob);
        this.video.src = url;
        this.video.load();
    }

    /**
     * Called when video metadata is loaded
     */
    async onVideoLoaded() {
        console.log('Video loaded, initial duration:', this.video.duration);

        // WebM files may report Infinity duration initially
        // We need to seek to get the real duration
        try {
            if (!isFinite(this.video.duration) || this.video.duration === 0) {
                await this.calculateDuration();
            } else {
                this.duration = this.video.duration;
            }
        } catch (e) {
            console.error('Failed to calculate duration:', e);
            // Fallback: estimate from blob size
            this.duration = Math.max(10, this.blob.size / 100000);
        }

        console.log('Final duration:', this.duration);

        this.trimStart = 0;
        this.trimEnd = this.duration;
        this.splits = [];
        this.disabledSegments.clear();

        this.updateHandlePositions();
        this.generateThumbnails();
        this.updateTimeDisplays();
        this.renderSplitUI();
    }

    /**
     * Calculate duration for WebM files with unknown duration
     */
    async calculateDuration() {
        return new Promise((resolve, reject) => {
            // Set a timeout in case seeking never completes
            const timeout = setTimeout(() => {
                console.warn('Duration calculation timed out, using fallback');
                this.duration = Math.max(10, this.blob.size / 100000);
                resolve();
            }, 3000);

            const onSeeked = () => {
                clearTimeout(timeout);
                this.video.removeEventListener('seeked', onSeeked);
                this.video.removeEventListener('error', onError);

                console.log('After seek, duration:', this.video.duration);
                this.duration = this.video.duration;

                // If still not finite, estimate from blob size (rough fallback)
                if (!isFinite(this.duration) || this.duration === 0) {
                    console.warn('Duration still not finite, using blob size estimate');
                    this.duration = Math.max(10, this.blob.size / 100000);
                }

                // Seek back to start
                this.video.currentTime = 0;
                resolve();
            };

            const onError = (e) => {
                clearTimeout(timeout);
                this.video.removeEventListener('seeked', onSeeked);
                this.video.removeEventListener('error', onError);
                console.error('Video error during duration calculation:', e);
                this.duration = Math.max(10, this.blob.size / 100000);
                resolve();
            };

            this.video.addEventListener('seeked', onSeeked);
            this.video.addEventListener('error', onError);

            // Seek to a very large time to force the browser to calculate duration
            this.video.currentTime = 1e101;
        });
    }

    /**
     * Generate thumbnail images for the timeline
     */
    async generateThumbnails() {
        this.thumbnailsContainer.innerHTML = '';

        const tempVideo = document.createElement('video');
        tempVideo.src = this.video.src;
        tempVideo.muted = true;

        await new Promise(resolve => {
            tempVideo.onloadedmetadata = resolve;
        });

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        // Calculate thumbnail dimensions
        const timelineWidth = this.timeline.offsetWidth;
        const thumbWidth = timelineWidth / this.thumbnailCount;
        const thumbHeight = this.timeline.offsetHeight;

        canvas.width = thumbWidth * 2; // Higher res for quality
        canvas.height = thumbHeight * 2;

        for (let i = 0; i < this.thumbnailCount; i++) {
            const time = (i / this.thumbnailCount) * this.duration;
            tempVideo.currentTime = time;

            await new Promise(resolve => {
                tempVideo.onseeked = resolve;
            });

            ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);

            const thumb = document.createElement('canvas');
            thumb.width = thumbWidth;
            thumb.height = thumbHeight;
            thumb.style.width = `${100 / this.thumbnailCount}%`;
            thumb.style.height = '100%';
            thumb.getContext('2d').drawImage(canvas, 0, 0, thumbWidth, thumbHeight);

            this.thumbnailsContainer.appendChild(thumb);
        }

        tempVideo.remove();
    }

    /**
     * Handle click on timeline to seek
     */
    handleTimelineClick(e) {
        if (e.target === this.startHandle || e.target === this.endHandle) return;
        if (e.target.closest('.trim-handle')) return;

        const rect = this.timeline.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percent = x / rect.width;
        const time = percent * this.duration;

        // Constrain to trim region
        const constrainedTime = Math.max(this.trimStart, Math.min(this.trimEnd, time));
        this.video.currentTime = constrainedTime;

        this.isDragging = 'playhead';
    }

    /**
     * Start dragging a handle
     */
    startDrag(e, type) {
        e.preventDefault();
        this.isDragging = type;
    }

    /**
     * Handle drag movement
     */
    handleDrag(e) {
        if (!this.isDragging) return;

        const rect = this.timeline.getBoundingClientRect();
        const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const percent = x / rect.width;
        const time = percent * this.duration;

        if (this.isDragging === 'start') {
            this.trimStart = Math.max(0, Math.min(this.trimEnd - 0.5, time));
            // Remove splits that fall outside the new trim range
            this.pruneSplits();
            this.updateHandlePositions();
            this.updateTimeDisplays();
            this.renderSplitUI();

            if (this.video.currentTime < this.trimStart) {
                this.video.currentTime = this.trimStart;
            }
        } else if (this.isDragging === 'end') {
            this.trimEnd = Math.min(this.duration, Math.max(this.trimStart + 0.5, time));
            // Remove splits that fall outside the new trim range
            this.pruneSplits();
            this.updateHandlePositions();
            this.updateTimeDisplays();
            this.renderSplitUI();

            if (this.video.currentTime > this.trimEnd) {
                this.video.currentTime = this.trimEnd;
            }
        } else if (this.isDragging === 'playhead') {
            const constrainedTime = Math.max(this.trimStart, Math.min(this.trimEnd, time));
            this.video.currentTime = constrainedTime;
        }

        if (this.onTrimChange) {
            this.onTrimChange(this.trimStart, this.trimEnd);
        }
    }

    /**
     * Stop dragging
     */
    stopDrag() {
        this.isDragging = null;
    }

    /**
     * Update handle positions based on trim values
     */
    updateHandlePositions() {
        // Guard against division by zero or invalid duration
        if (!this.duration || !isFinite(this.duration) || this.duration <= 0) {
            return;
        }

        const startPercent = Math.max(0, Math.min(100, (this.trimStart / this.duration) * 100));
        const endPercent = Math.max(0, Math.min(100, (this.trimEnd / this.duration) * 100));

        this.startHandle.style.left = `${startPercent}%`;
        this.endHandle.style.left = `${endPercent}%`;

        // Update progress bar (highlighted region)
        this.progressBar.style.left = `${startPercent}%`;
        this.progressBar.style.width = `${endPercent - startPercent}%`;
    }

    /**
     * Update playhead position based on video time
     */
    updatePlayhead() {
        // Guard against division by zero or invalid duration
        if (!this.duration || !isFinite(this.duration) || this.duration <= 0) {
            return;
        }

        const percent = Math.max(0, Math.min(100, (this.video.currentTime / this.duration) * 100));
        this.playhead.style.left = `${percent}%`;

        // Update current time display
        const currentTimeEl = document.getElementById('trim-current-time');
        if (currentTimeEl) {
            currentTimeEl.textContent = this.formatTime(this.video.currentTime);
        }

        // Skip disabled segments during playback
        if (!this.video.paused && this.splits.length > 0) {
            const segment = this.getSegmentAtTime(this.video.currentTime);
            if (segment && !segment.enabled) {
                const segments = this.getSegments();
                const nextEnabled = segments.find(s => s.enabled && s.start >= segment.end);
                if (nextEnabled) {
                    this.video.currentTime = nextEnabled.start;
                } else {
                    this.video.pause();
                    const firstEnabled = segments.find(s => s.enabled);
                    if (firstEnabled) {
                        this.video.currentTime = firstEnabled.start;
                    }
                }
                return;
            }
        }

        // Loop within trim region if playing
        if (!this.video.paused && this.video.currentTime >= this.trimEnd) {
            this.video.currentTime = this.trimStart;
        }
    }

    /**
     * Update time displays
     */
    updateTimeDisplays() {
        const durationEl = document.getElementById('trim-duration');
        const startTimeEl = document.getElementById('trim-start-time');
        const endTimeEl = document.getElementById('trim-end-time');

        const safeStart = isFinite(this.trimStart) ? this.trimStart : 0;
        const safeEnd = isFinite(this.trimEnd) && this.trimEnd > 0
            ? this.trimEnd
            : (isFinite(this.duration) && this.duration > 0 ? this.duration : 0);

        if (durationEl) {
            // Show effective duration (only enabled segments)
            const enabledDuration = this.getEnabledDuration();
            durationEl.textContent = this.formatTime(enabledDuration);
        }
        if (startTimeEl) {
            startTimeEl.textContent = this.formatTime(safeStart);
        }
        if (endTimeEl) {
            endTimeEl.textContent = this.formatTime(safeEnd);
        }
    }

    // ===== SPLIT / CUT METHODS =====

    /**
     * Add a split at the current playhead position
     * @returns {boolean} True if split was added
     */
    addSplitAtPlayhead() {
        const time = this.video.currentTime;

        // Must be within trim range with some margin
        if (time <= this.trimStart + 0.5 || time >= this.trimEnd - 0.5) {
            return false;
        }

        // Don't add duplicate splits (within 0.5s tolerance)
        if (this.splits.some(s => Math.abs(s - time) < 0.5)) {
            return false;
        }

        // Determine which segment this split falls in, to preserve disabled state
        const oldSegments = this.getSegments();
        const oldSegment = oldSegments.find(s => time >= s.start && time < s.end);
        const oldIndex = oldSegment ? oldSegment.index : -1;
        const wasDisabled = oldSegment ? !oldSegment.enabled : false;

        this.splits.push(time);
        this.splits.sort((a, b) => a - b);

        // Remap disabled segment indices (a segment was split into two)
        const newDisabled = new Set();
        this.disabledSegments.forEach(idx => {
            if (idx < oldIndex) {
                newDisabled.add(idx);
            } else if (idx === oldIndex) {
                // Both halves inherit the disabled state
                newDisabled.add(idx);
                newDisabled.add(idx + 1);
            } else {
                newDisabled.add(idx + 1);
            }
        });
        this.disabledSegments = newDisabled;

        this.renderSplitUI();
        this.updateTimeDisplays();

        if (this.onSegmentsChange) {
            this.onSegmentsChange(this.getSegments());
        }

        return true;
    }

    /**
     * Toggle a segment's enabled/disabled state
     * @param {number} segmentIndex
     */
    toggleSegment(segmentIndex) {
        if (this.disabledSegments.has(segmentIndex)) {
            this.disabledSegments.delete(segmentIndex);
        } else {
            // Don't allow disabling ALL segments
            const segments = this.getSegments();
            const enabledCount = segments.filter(s => s.enabled).length;
            if (enabledCount <= 1) {
                return;
            }
            this.disabledSegments.add(segmentIndex);
        }

        this.renderSplitUI();
        this.updateTimeDisplays();

        if (this.onSegmentsChange) {
            this.onSegmentsChange(this.getSegments());
        }
    }

    /**
     * Clear all splits and disabled segments
     */
    clearSplits() {
        this.splits = [];
        this.disabledSegments.clear();
        this.renderSplitUI();
        this.updateTimeDisplays();

        if (this.onSegmentsChange) {
            this.onSegmentsChange(this.getSegments());
        }
    }

    /**
     * Remove splits that fall outside the current trim range
     */
    pruneSplits() {
        const before = this.splits.length;
        this.splits = this.splits.filter(s => s > this.trimStart + 0.1 && s < this.trimEnd - 0.1);
        if (this.splits.length !== before) {
            // Indices changed, clear disabled to avoid stale references
            this.disabledSegments.clear();
        }
    }

    /**
     * Get all segments (defined by trim boundaries and splits)
     * @returns {Array<{index: number, start: number, end: number, enabled: boolean}>}
     */
    getSegments() {
        const boundaries = [
            this.trimStart,
            ...this.splits.filter(s => s > this.trimStart && s < this.trimEnd),
            this.trimEnd
        ];
        boundaries.sort((a, b) => a - b);

        const segments = [];
        for (let i = 0; i < boundaries.length - 1; i++) {
            segments.push({
                index: i,
                start: boundaries[i],
                end: boundaries[i + 1],
                enabled: !this.disabledSegments.has(i)
            });
        }
        return segments;
    }

    /**
     * Get only enabled segments (for export)
     * @returns {Array<{start: number, end: number}>}
     */
    getEnabledSegments() {
        return this.getSegments().filter(s => s.enabled);
    }

    /**
     * Get total duration of enabled segments
     * @returns {number}
     */
    getEnabledDuration() {
        return this.getEnabledSegments().reduce((sum, s) => sum + (s.end - s.start), 0);
    }

    /**
     * Get the segment at a given time
     * @param {number} time
     * @returns {Object|undefined}
     */
    getSegmentAtTime(time) {
        const segments = this.getSegments();
        return segments.find(s => time >= s.start && time < s.end);
    }

    /**
     * Whether any splits have been placed
     * @returns {boolean}
     */
    hasSplits() {
        return this.splits.length > 0;
    }

    // ===== RENDER METHODS =====

    /**
     * Render all split-related UI
     */
    renderSplitUI() {
        this.renderSplitMarkers();
        this.renderSegmentOverlays();
        this.renderSegmentBar();
    }

    /**
     * Render vertical split markers on the timeline
     */
    renderSplitMarkers() {
        if (!this.splitMarkersContainer) return;
        this.splitMarkersContainer.innerHTML = '';

        if (!this.duration || !isFinite(this.duration) || this.duration <= 0) return;

        this.splits.forEach(splitTime => {
            const percent = (splitTime / this.duration) * 100;
            const marker = document.createElement('div');
            marker.className = 'split-marker';
            marker.style.left = `${percent}%`;
            this.splitMarkersContainer.appendChild(marker);
        });
    }

    /**
     * Render dimmed overlays on disabled segments
     */
    renderSegmentOverlays() {
        if (!this.segmentOverlaysContainer) return;
        this.segmentOverlaysContainer.innerHTML = '';

        if (!this.duration || !isFinite(this.duration) || this.duration <= 0) return;

        const segments = this.getSegments();
        segments.forEach(seg => {
            if (!seg.enabled) {
                const overlay = document.createElement('div');
                overlay.className = 'segment-overlay disabled';
                const startPercent = (seg.start / this.duration) * 100;
                const widthPercent = ((seg.end - seg.start) / this.duration) * 100;
                overlay.style.left = `${startPercent}%`;
                overlay.style.width = `${widthPercent}%`;
                this.segmentOverlaysContainer.appendChild(overlay);
            }
        });
    }

    /**
     * Render clickable segment blocks below the timeline
     */
    renderSegmentBar() {
        if (!this.segmentBar) return;
        this.segmentBar.innerHTML = '';

        // Only show segment bar when splits exist
        if (this.splits.length === 0) return;

        const segments = this.getSegments();
        segments.forEach(seg => {
            const block = document.createElement('div');
            block.className = `segment-block${seg.enabled ? '' : ' disabled'}`;

            // Make block width proportional to segment duration
            const duration = seg.end - seg.start;
            block.style.flex = `${duration} 0 0`;

            block.textContent = `${this.formatTime(seg.start)} - ${this.formatTime(seg.end)}`;
            block.title = seg.enabled
                ? 'Click to remove this segment'
                : 'Click to restore this segment';

            block.addEventListener('click', () => {
                this.toggleSegment(seg.index);
            });

            this.segmentBar.appendChild(block);
        });
    }

    // ===== UTILITY METHODS =====

    /**
     * Format time as MM:SS
     * @param {number} seconds
     * @returns {string}
     */
    formatTime(seconds) {
        // Handle invalid values
        if (!isFinite(seconds) || isNaN(seconds) || seconds < 0) {
            return '00:00';
        }
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    /**
     * Get trim values (legacy, for simple start/end trim)
     * @returns {Object} Start and end times in seconds
     */
    getTrimValues() {
        return {
            start: this.trimStart,
            end: this.trimEnd,
            duration: this.trimEnd - this.trimStart
        };
    }

    /**
     * Check if video has been trimmed or cut
     * @returns {boolean}
     */
    hasTrimmed() {
        return this.trimStart > 0.1
            || this.trimEnd < this.duration - 0.1
            || this.disabledSegments.size > 0;
    }

    /**
     * Play/pause toggle
     */
    togglePlayback() {
        if (this.video.paused) {
            if (this.video.currentTime >= this.trimEnd) {
                this.video.currentTime = this.trimStart;
            }
            // If currently on a disabled segment, jump to next enabled
            if (this.splits.length > 0) {
                const segment = this.getSegmentAtTime(this.video.currentTime);
                if (segment && !segment.enabled) {
                    const segments = this.getSegments();
                    const nextEnabled = segments.find(s => s.enabled && s.start >= segment.end);
                    if (nextEnabled) {
                        this.video.currentTime = nextEnabled.start;
                    } else {
                        const firstEnabled = segments.find(s => s.enabled);
                        if (firstEnabled) {
                            this.video.currentTime = firstEnabled.start;
                        }
                    }
                }
            }
            this.video.play();
        } else {
            this.video.pause();
        }
    }

    /**
     * Clean up
     */
    destroy() {
        if (this.video.src) {
            URL.revokeObjectURL(this.video.src);
        }
    }
}

// Export as global
window.Trimmer = Trimmer;
