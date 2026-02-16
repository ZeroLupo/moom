/**
 * Compositor - Handles compositing screen capture with webcam overlay
 * Uses Canvas API to combine streams into a single video output
 */
class Compositor {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.screenVideo = null;
        this.webcamVideo = null;
        this.animationId = null;
        this.isRunning = false;

        // Webcam overlay settings
        this.webcamSettings = {
            enabled: true,
            x: 0,        // Position from right edge
            y: 0,        // Position from bottom edge
            size: 150,   // Diameter of the circle
            borderWidth: 5
        };

        // Colors for Martini ring
        this.ringColors = ['#0f1a2b', '#00b4e6', '#e32636'];
        this.ringRotation = 0;
    }

    /**
     * Set up the compositor with video streams
     * @param {MediaStream} screenStream - The screen capture stream
     * @param {MediaStream} webcamStream - The webcam stream (optional)
     * @param {Object} options - Configuration options
     */
    setup(screenStream, webcamStream = null, options = {}) {
        // Create video element for screen
        this.screenVideo = document.createElement('video');
        this.screenVideo.srcObject = screenStream;
        this.screenVideo.muted = true;
        this.screenVideo.playsInline = true;

        // Set canvas dimensions to match screen capture
        const videoTrack = screenStream.getVideoTracks()[0];
        const settings = videoTrack.getSettings();
        this.canvas.width = settings.width || 1920;
        this.canvas.height = settings.height || 1080;

        // Create video element for webcam
        if (webcamStream) {
            this.webcamVideo = document.createElement('video');
            this.webcamVideo.srcObject = webcamStream;
            this.webcamVideo.muted = true;
            this.webcamVideo.playsInline = true;
        }

        // Apply options
        if (options.webcamSize) {
            this.webcamSettings.size = options.webcamSize;
        }
        if (options.webcamEnabled !== undefined) {
            this.webcamSettings.enabled = options.webcamEnabled;
        }

        // Default position: bottom-right with padding
        this.webcamSettings.x = this.canvas.width - this.webcamSettings.size - 40;
        this.webcamSettings.y = this.canvas.height - this.webcamSettings.size - 40;
    }

    /**
     * Start the compositing loop
     * @returns {Promise<MediaStream>} The composited video stream
     */
    async start() {
        if (this.isRunning) return;

        // Start video playback
        await this.screenVideo.play();
        if (this.webcamVideo) {
            await this.webcamVideo.play();
        }

        this.isRunning = true;
        this.render();

        // Return canvas stream at the desired framerate
        return this.canvas.captureStream(30);
    }

    /**
     * Main render loop
     */
    render() {
        if (!this.isRunning) return;

        // Clear canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Draw screen capture
        if (this.screenVideo.readyState >= 2) {
            this.ctx.drawImage(
                this.screenVideo,
                0, 0,
                this.canvas.width, this.canvas.height
            );
        }

        // Draw webcam overlay
        if (this.webcamSettings.enabled && this.webcamVideo && this.webcamVideo.readyState >= 2) {
            this.drawWebcamOverlay();
        }

        this.animationId = requestAnimationFrame(() => this.render());
    }

    /**
     * Draw the circular webcam overlay with Martini ring
     */
    drawWebcamOverlay() {
        const { x, y, size, borderWidth } = this.webcamSettings;
        const centerX = x + size / 2;
        const centerY = y + size / 2;
        const radius = size / 2;

        this.ctx.save();

        // Draw animated Martini ring
        this.ringRotation += 0.5; // Rotation speed
        this.drawMartiniRing(centerX, centerY, radius + borderWidth, borderWidth);

        // Create circular clip for webcam
        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius - 2, 0, Math.PI * 2);
        this.ctx.closePath();
        this.ctx.clip();

        // Draw webcam video, maintaining aspect ratio and centering
        const videoWidth = this.webcamVideo.videoWidth;
        const videoHeight = this.webcamVideo.videoHeight;
        const aspectRatio = videoWidth / videoHeight;

        let drawWidth, drawHeight, offsetX, offsetY;

        if (aspectRatio > 1) {
            // Video is wider than tall
            drawHeight = size;
            drawWidth = size * aspectRatio;
            offsetX = x - (drawWidth - size) / 2;
            offsetY = y;
        } else {
            // Video is taller than wide
            drawWidth = size;
            drawHeight = size / aspectRatio;
            offsetX = x;
            offsetY = y - (drawHeight - size) / 2;
        }

        // Mirror the webcam horizontally for natural feel
        this.ctx.translate(centerX, centerY);
        this.ctx.scale(-1, 1);
        this.ctx.translate(-centerX, -centerY);

        this.ctx.drawImage(
            this.webcamVideo,
            offsetX, offsetY,
            drawWidth, drawHeight
        );

        this.ctx.restore();
    }

    /**
     * Draw the animated Martini racing stripe ring
     */
    drawMartiniRing(cx, cy, radius, width) {
        const segments = 3;
        const segmentAngle = (Math.PI * 2) / segments;
        const startAngle = (this.ringRotation * Math.PI) / 180;

        for (let i = 0; i < segments; i++) {
            const angle = startAngle + i * segmentAngle;
            this.ctx.beginPath();
            this.ctx.arc(
                cx, cy, radius,
                angle, angle + segmentAngle
            );
            this.ctx.lineWidth = width;
            this.ctx.strokeStyle = this.ringColors[i];
            this.ctx.stroke();
        }
    }

    /**
     * Update webcam position (for drag and drop)
     * @param {number} x - New X position
     * @param {number} y - New Y position
     */
    setWebcamPosition(x, y) {
        // Constrain to canvas bounds
        const size = this.webcamSettings.size;
        this.webcamSettings.x = Math.max(0, Math.min(this.canvas.width - size, x));
        this.webcamSettings.y = Math.max(0, Math.min(this.canvas.height - size, y));
    }

    /**
     * Update webcam size
     * @param {number} size - New diameter
     */
    setWebcamSize(size) {
        this.webcamSettings.size = size;
    }

    /**
     * Enable/disable webcam overlay
     * @param {boolean} enabled
     */
    setWebcamEnabled(enabled) {
        this.webcamSettings.enabled = enabled;
    }

    /**
     * Get current webcam settings
     * @returns {Object}
     */
    getWebcamSettings() {
        return { ...this.webcamSettings };
    }

    /**
     * Convert preview coordinates to canvas coordinates
     * @param {number} previewX - X position in preview element
     * @param {number} previewY - Y position in preview element
     * @param {HTMLElement} previewElement - The preview container
     * @returns {Object} Canvas coordinates
     */
    previewToCanvasCoords(previewX, previewY, previewElement) {
        const rect = previewElement.getBoundingClientRect();
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;

        return {
            x: previewX * scaleX,
            y: previewY * scaleY
        };
    }

    /**
     * Convert canvas coordinates to preview coordinates
     * @param {number} canvasX - X position in canvas
     * @param {number} canvasY - Y position in canvas
     * @param {HTMLElement} previewElement - The preview container
     * @returns {Object} Preview coordinates
     */
    canvasToPreviewCoords(canvasX, canvasY, previewElement) {
        const rect = previewElement.getBoundingClientRect();
        const scaleX = rect.width / this.canvas.width;
        const scaleY = rect.height / this.canvas.height;

        return {
            x: canvasX * scaleX,
            y: canvasY * scaleY
        };
    }

    /**
     * Stop the compositor
     */
    stop() {
        this.isRunning = false;

        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }

        if (this.screenVideo) {
            this.screenVideo.pause();
            this.screenVideo.srcObject = null;
            this.screenVideo = null;
        }

        if (this.webcamVideo) {
            this.webcamVideo.pause();
            this.webcamVideo.srcObject = null;
            this.webcamVideo = null;
        }
    }
}

// Export as global
window.Compositor = Compositor;
