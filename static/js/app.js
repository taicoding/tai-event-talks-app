document.addEventListener('DOMContentLoaded', () => {
    // --- Application State ---
    let updates = [];
    let selectedIndices = new Set();
    let currentFilter = 'all';
    let searchQuery = '';
    let composerTargetUpdate = null;

    // --- DOM Elements ---
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = document.getElementById('refresh-icon');
    const lastUpdatedTime = document.getElementById('last-updated-time');
    const statusText = document.getElementById('status-text');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search-btn');
    const filterPillsContainer = document.getElementById('filter-pills-container');
    const resultsCountNum = document.getElementById('results-count-num');
    const notesGrid = document.getElementById('notes-grid');
    
    // States
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const emptyState = document.getElementById('empty-state');
    const retryBtn = document.getElementById('retry-btn');
    
    // Selection Bar
    const selectionSummaryContainer = document.getElementById('selection-summary-container');
    const selectedCountNum = document.getElementById('selected-count-num');
    const multiTweetBtn = document.getElementById('multi-tweet-btn');
    const clearSelectionBtn = document.getElementById('clear-selection-btn');

    // Composer Modal
    const composerModal = document.getElementById('composer-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const templateSelect = document.getElementById('template-select');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const progressCircle = document.querySelector('.progress-ring__circle');
    const hashtagButtons = document.querySelectorAll('.hashtag-btn');
    const tweetPreviewText = document.getElementById('tweet-preview-text');
    const linkPreviewTitle = document.getElementById('link-preview-title');
    const tweetPreviewLinkCard = document.getElementById('tweet-preview-link-card');
    const copyTweetBtn = document.getElementById('copy-tweet-btn');
    const sendTweetBtn = document.getElementById('send-tweet-btn');
    
    // Toast
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // SVG Circumference calculation
    const circleRadius = 11;
    const circleCircumference = 2 * Math.PI * circleRadius; // ~69.115
    if (progressCircle) {
        progressCircle.style.strokeDasharray = `${circleCircumference} ${circleCircumference}`;
        progressCircle.style.strokeDashoffset = circleCircumference;
    }

    // --- API Interactions ---
    
    async function fetchUpdates(forceRefresh = false) {
        setLoading(true);
        try {
            const url = `/api/releases?refresh=${forceRefresh}`;
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Server returned status ${response.status}`);
            }
            const data = await response.json();
            
            // Format updates: give each a unique client-side ID
            updates = data.updates.map((update, index) => ({
                id: index,
                ...update
            }));
            
            // Update UI timestamp
            lastUpdatedTime.textContent = data.last_updated || 'Just now';
            
            // Set sync status text
            if (data.status === 'fresh') {
                statusText.textContent = 'Synced (Live)';
                statusText.parentElement.querySelector('.status-dot').className = 'status-dot green';
            } else if (data.status === 'cached') {
                statusText.textContent = 'Synced (Cached)';
                statusText.parentElement.querySelector('.status-dot').className = 'status-dot green';
            } else {
                statusText.textContent = 'Updated with warnings';
                statusText.parentElement.querySelector('.status-dot').className = 'status-dot amber';
            }

            selectedIndices.clear();
            updateSelectionBar();
            renderNotes();
            setError(false);
        } catch (error) {
            console.error('Error loading updates:', error);
            setError(true, error.message);
        } finally {
            setLoading(false);
        }
    }

    // --- UI State Toggles ---

    function setLoading(isLoading) {
        if (isLoading) {
            loadingState.style.display = 'flex';
            notesGrid.style.display = 'none';
            emptyState.style.display = 'none';
            errorState.style.display = 'none';
            refreshBtn.classList.add('loading');
            refreshIcon.classList.add('fa-spin');
        } else {
            loadingState.style.display = 'none';
            refreshBtn.classList.remove('loading');
            refreshIcon.classList.remove('fa-spin');
        }
    }

    function setError(isError, message = '') {
        if (isError) {
            errorState.style.display = 'flex';
            notesGrid.style.display = 'none';
            emptyState.style.display = 'none';
            loadingState.style.display = 'none';
            document.getElementById('error-message').textContent = message || 'Could not reach BigQuery feed server.';
        } else {
            errorState.style.display = 'none';
        }
    }

    // --- Rendering Logic ---

    function renderNotes() {
        // Filter elements
        const filtered = updates.filter(update => {
            const matchesFilter = currentFilter === 'all' || 
                update.type.toLowerCase() === currentFilter.toLowerCase();
            
            const matchSearch = searchQuery === '' || 
                update.date.toLowerCase().includes(searchQuery) ||
                update.type.toLowerCase().includes(searchQuery) ||
                update.summary_text.toLowerCase().includes(searchQuery) ||
                update.content_html.toLowerCase().includes(searchQuery);
                
            return matchesFilter && matchSearch;
        });

        // Update stats
        resultsCountNum.textContent = filtered.length;

        if (filtered.length === 0) {
            notesGrid.style.display = 'none';
            emptyState.style.display = 'flex';
            return;
        }

        emptyState.style.display = 'none';
        notesGrid.style.display = 'grid';

        // Render cards
        notesGrid.innerHTML = filtered.map(update => {
            const isSelected = selectedIndices.has(update.id);
            const cardClass = `note-card type-${update.type.toLowerCase()} ${isSelected ? 'selected' : ''}`;
            const badgeClass = `badge ${update.type.toLowerCase()}`;
            
            return `
                <article class="${cardClass}" data-id="${update.id}">
                    <div class="card-header-row">
                        <span class="${badgeClass}">${update.type}</span>
                        <span class="card-date">
                            <i class="fa-regular fa-calendar"></i> ${update.date}
                        </span>
                    </div>
                    <div class="card-body">
                        ${update.content_html}
                    </div>
                    <div class="card-actions">
                        <label class="select-wrapper">
                            <input type="checkbox" class="card-select-checkbox" data-id="${update.id}" ${isSelected ? 'checked' : ''}>
                            <span>Select Update</span>
                        </label>
                        <button class="btn btn-tweet-now" data-id="${update.id}">
                            <i class="fa-brands fa-x-twitter"></i> Tweet
                        </button>
                    </div>
                </article>
            `;
        }).join('');

        // Attach event listeners to card interactive elements
        document.querySelectorAll('.card-select-checkbox').forEach(chk => {
            chk.addEventListener('change', (e) => {
                const id = parseInt(e.target.dataset.id);
                if (e.target.checked) {
                    selectedIndices.add(id);
                } else {
                    selectedIndices.delete(id);
                }
                updateSelectionBar();
                
                // Toggle card selected class
                const card = document.querySelector(`.note-card[data-id="${id}"]`);
                if (card) {
                    card.classList.toggle('selected', e.target.checked);
                }
            });
        });

        document.querySelectorAll('.btn-tweet-now').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = parseInt(btn.dataset.id);
                openComposer(id);
            });
        });
        
        // Clicking card selects it (except when clicking a link or button)
        document.querySelectorAll('.note-card').forEach(card => {
            card.addEventListener('click', (e) => {
                // Ignore clicks on links, checkboxes, or buttons
                if (e.target.tagName === 'A' || 
                    e.target.tagName === 'BUTTON' || 
                    e.target.tagName === 'INPUT' || 
                    e.target.closest('a') || 
                    e.target.closest('button') || 
                    e.target.closest('label')) {
                    return;
                }
                
                const id = parseInt(card.dataset.id);
                const chk = card.querySelector('.card-select-checkbox');
                if (chk) {
                    chk.checked = !chk.checked;
                    chk.dispatchEvent(new Event('change'));
                }
            });
        });
    }

    function updateSelectionBar() {
        const count = selectedIndices.size;
        if (count > 0) {
            selectionSummaryContainer.style.display = 'flex';
            selectedCountNum.textContent = count;
        } else {
            selectionSummaryContainer.style.display = 'none';
        }
    }

    // --- Tweet Generation & Composer Modal ---

    // Clean description helper for tweets
    function cleanForTweet(text, maxLength = 160) {
        if (!text) return "";
        let cleaned = text.trim();
        if (cleaned.length > maxLength) {
            cleaned = cleaned.substring(0, maxLength - 3) + "...";
        }
        return cleaned;
    }

    function generateTweetText(update, template) {
        const date = update.date;
        const type = update.type.toUpperCase();
        const link = update.entry_link || "https://cloud.google.com/bigquery";
        
        // Summarize text
        let snippet = cleanForTweet(update.summary_text, 140);
        
        switch (template) {
            case 'excited':
                return `🚀 Google Cloud BigQuery Update (${date})!\n\nNew ${update.type.toLowerCase()} released:\n"${snippet}"\n\nFull release notes here 👇\n${link}\n\n#BigQuery #GoogleCloud #GCP`;
                
            case 'tech':
                return `🛠️ BigQuery Release Note [${type}]\n\nDetails: ${snippet}\n\nPerfect for data teams optimizing cloud data warehouses. Check details:\n${link}\n\n#BigQuery #DataEngineering #Cloud`;
                
            case 'brief':
                return `New BigQuery ${update.type.toLowerCase()} (${date}):\n"${update.summary_text.substring(0, 160)}..."\n\nLink: ${link}`;
                
            case 'classic':
            default:
                return `BigQuery Update [${date}] (${update.type}):\n\n${snippet}\n\nRead more details in the docs:\n${link}\n\n#BigQuery #GoogleCloud`;
        }
    }

    function openComposer(updateIdOrArray) {
        let selectedUpdate = null;
        
        if (typeof updateIdOrArray === 'number') {
            selectedUpdate = updates.find(u => u.id === updateIdOrArray);
        } else if (selectedIndices.size > 0) {
            // Take the first selected update from multi-select
            const firstId = Array.from(selectedIndices)[0];
            selectedUpdate = updates.find(u => u.id === firstId);
        }

        if (!selectedUpdate) return;
        composerTargetUpdate = selectedUpdate;

        // Reset template dropdown to classic
        templateSelect.value = 'classic';
        
        // Render initial tweet text
        const text = generateTweetText(composerTargetUpdate, 'classic');
        tweetTextarea.value = text;
        
        // Set up Link Preview Card
        linkPreviewTitle.textContent = `${composerTargetUpdate.type} - BigQuery Release Notes (${composerTargetUpdate.date})`;
        
        // Update character counts and preview
        updateTweetPreview();
        
        // Show modal
        composerModal.style.display = 'flex';
        tweetTextarea.focus();
    }

    function updateTweetPreview() {
        const text = tweetTextarea.value;
        const charCount = text.length;
        const limit = 280;
        const remaining = limit - charCount;
        
        // Update counts
        charCounter.textContent = remaining;
        
        // Live preview post representation (converting links to anchors style)
        // Detect links in input text and style them blue
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        let previewHtml = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(urlRegex, '<span style="color: var(--twitter-blue);">$1</span>')
            .replace(/(#[a-zA-Z0-9_]+)/g, '<span style="color: var(--twitter-blue);">$1</span>')
            .replace(/\n/g, '<br>');
            
        tweetPreviewText.innerHTML = previewHtml;

        // Circular progress indicator calculations
        if (progressCircle) {
            const percentage = Math.min(charCount / limit, 1.0);
            const offset = circleCircumference - (percentage * circleCircumference);
            progressCircle.style.strokeDashoffset = offset;
            
            // Colors warning triggers
            if (charCount >= limit) {
                progressCircle.style.stroke = '#ef4444'; // Red
                charCounter.style.color = '#ef4444';
            } else if (remaining <= 20) {
                progressCircle.style.stroke = '#f59e0b'; // Amber
                charCounter.style.color = '#f59e0b';
            } else {
                progressCircle.style.stroke = 'var(--color-bq-blue)'; // Blue
                charCounter.style.color = 'var(--text-muted)';
            }
        }
    }

    function showToast(message, type = 'success') {
        toastMessage.textContent = message;
        if (type === 'success') {
            toast.style.background = '#10b981';
            toast.querySelector('i').className = 'fa-solid fa-circle-check';
        } else {
            toast.style.background = '#ef4444';
            toast.querySelector('i').className = 'fa-solid fa-circle-xmark';
        }
        
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }

    // --- Event Listeners ---

    // Refresh actions
    refreshBtn.addEventListener('click', () => fetchUpdates(true));
    retryBtn.addEventListener('click', () => fetchUpdates(true));

    // Search Box Search Inputs (with simple debounce)
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        
        // Show/hide clear button
        if (searchQuery) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }

        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            renderNotes();
        }, 200);
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        renderNotes();
        searchInput.focus();
    });

    // Filtering category pills
    filterPillsContainer.addEventListener('click', (e) => {
        const pill = e.target.closest('.filter-pill');
        if (!pill) return;

        // Toggle active style
        filterPillsContainer.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');

        // Apply filter
        currentFilter = pill.dataset.type;
        renderNotes();
    });

    // Multi select Tweet compose button
    multiTweetBtn.addEventListener('click', () => {
        if (selectedIndices.size > 0) {
            openComposer(Array.from(selectedIndices));
        }
    });

    clearSelectionBtn.addEventListener('click', () => {
        selectedIndices.clear();
        document.querySelectorAll('.card-select-checkbox').forEach(chk => {
            chk.checked = false;
        });
        document.querySelectorAll('.note-card').forEach(card => {
            card.classList.remove('selected');
        });
        updateSelectionBar();
    });

    // Modal Events
    closeModalBtn.addEventListener('click', () => {
        composerModal.style.display = 'none';
    });
    
    // Close modal on background overlay click
    composerModal.addEventListener('click', (e) => {
        if (e.target === composerModal) {
            composerModal.style.display = 'none';
        }
    });

    // Change templates dropdown
    templateSelect.addEventListener('change', (e) => {
        if (!composerTargetUpdate) return;
        const selectedTemplate = e.target.value;
        const text = generateTweetText(composerTargetUpdate, selectedTemplate);
        tweetTextarea.value = text;
        updateTweetPreview();
    });

    // Text area edits
    tweetTextarea.addEventListener('input', updateTweetPreview);

    // Hashtag helper buttons
    hashtagButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.dataset.tag;
            const text = tweetTextarea.value;
            
            // Append with space
            if (text.includes(tag)) return; // Prevent duplicates
            
            const separator = text.length > 0 && !text.endsWith(' ') ? ' ' : '';
            tweetTextarea.value = text + separator + tag;
            updateTweetPreview();
            tweetTextarea.focus();
        });
    });

    // Copy to clipboard
    copyTweetBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(tweetTextarea.value);
            showToast('Tweet copied to clipboard!');
        } catch (err) {
            console.error('Failed to copy text: ', err);
            showToast('Failed to copy to clipboard', 'error');
        }
    });

    // Post to Twitter (Web Intent)
    sendTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        const encodedText = encodeURIComponent(text);
        const intentUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        
        // Open Twitter Web Intent in a popup or new tab
        const width = 575;
        const height = 400;
        const left = (window.innerWidth - width) / 2;
        const top = (window.innerHeight - height) / 2;
        const windowFeatures = `status=0,width=${width},height=${height},top=${top},left=${left}`;
        
        window.open(intentUrl, 'TwitterShare', windowFeatures);
    });

    // Initialize application data
    fetchUpdates();
});
