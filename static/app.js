// Application State
let appState = {
    releases: [],
    selectedIds: new Set(),
    searchQuery: '',
    filterType: 'all',
    lastUpdated: null,
    source: 'cache'
};

// DOM Elements
const elements = {
    cardsGrid: document.getElementById('cards-grid'),
    loadingSkeleton: document.getElementById('loading-skeleton'),
    emptyState: document.getElementById('empty-state'),
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    searchInput: document.getElementById('search-input'),
    typeFilters: document.getElementById('type-filters'),
    actionBar: document.getElementById('action-bar'),
    selectionCount: document.getElementById('selection-count'),
    tweetBtn: document.getElementById('tweet-btn'),
    deselectBtn: document.getElementById('deselect-btn'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    lastUpdatedTime: document.getElementById('last-updated-time'),
    statusSource: document.getElementById('status-source'),
    sourceDot: document.getElementById('source-dot'),
    toastContainer: document.getElementById('toast-container'),
    
    // Stats elements
    statTotal: document.querySelector('#stat-total .stat-value'),
    statFeatures: document.querySelector('#stat-features .stat-value'),
    statChanges: document.querySelector('#stat-changes .stat-value'),
    statIssues: document.querySelector('#stat-issues .stat-value')
};

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Event Listeners Setup
function setupEventListeners() {
    // Refresh button click
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Real-time search input
    elements.searchInput.addEventListener('input', (e) => {
        appState.searchQuery = e.target.value.trim().toLowerCase();
        render();
    });

    // Category filter tabs
    elements.typeFilters.addEventListener('click', (e) => {
        const tab = e.target.closest('.filter-tab');
        if (!tab) return;

        // Toggle active visual state
        document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        appState.filterType = tab.dataset.type;
        render();
    });

    // Reset filters button
    elements.resetFiltersBtn.addEventListener('click', clearFilters);

    // Floating action bar deselect
    elements.deselectBtn.addEventListener('click', deselectAll);

    // Floating action bar Tweet button
    elements.tweetBtn.addEventListener('click', tweetSelected);
}

// Fetch Release Notes
async function fetchReleases(forceRefresh = false) {
    showLoading(true);
    
    // Animate spinner
    elements.refreshIcon.classList.add('spinning');
    elements.refreshBtn.disabled = true;

    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`Server returned status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'success') {
            appState.releases = data.releases;
            appState.source = data.source;
            appState.lastUpdated = data.last_updated;
            
            // Clear selections when new data is loaded
            appState.selectedIds.clear();
            
            updateHeaderMeta();
            updateStatsDashboard();
            render();
            
            const sourceStr = data.source === 'network' ? 'fresh feed' : 'local cache';
            showToast(`Successfully loaded release notes from ${sourceStr}!`, 'success');
        } else {
            throw new Error(data.message || 'Unknown error occurred');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showToast(`Error: ${error.message}. Please try again.`, 'error');
        
        // Show empty state if there are no items
        if (appState.releases.length === 0) {
            elements.emptyState.classList.remove('hidden');
        }
    } finally {
        showLoading(false);
        elements.refreshIcon.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
    }
}

// Update Header Meta (Last updated & source)
function updateHeaderMeta() {
    if (appState.lastUpdated) {
        const date = new Date(appState.lastUpdated * 1000);
        elements.lastUpdatedTime.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' (' + date.toLocaleDateString() + ')';
    }
    
    // Update source badge
    let sourceText = 'Source: Cache';
    elements.sourceDot.className = 'status-dot';
    
    if (appState.source === 'network') {
        sourceText = 'Source: Feed Live';
        elements.sourceDot.classList.add('green');
    } else if (appState.source === 'cache_fallback') {
        sourceText = 'Source: Cache (Offline)';
        elements.sourceDot.classList.add('orange');
    } else {
        sourceText = 'Source: Cache';
        elements.sourceDot.classList.add('green');
    }
    elements.statusSource.textContent = sourceText;
}

// Update Stats Panel numbers
function updateStatsDashboard() {
    const total = appState.releases.length;
    const features = appState.releases.filter(r => r.type.toLowerCase() === 'feature').length;
    const changes = appState.releases.filter(r => r.type.toLowerCase() === 'change').length;
    // Group Issues and Deprecations
    const issuesAndDepr = appState.releases.filter(r => {
        const type = r.type.toLowerCase();
        return type === 'issue' || type === 'deprecation' || type === 'deprecated' || type === 'known issue' || type === 'fixed';
    }).length;
    
    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = features;
    elements.statChanges.textContent = changes;
    elements.statIssues.textContent = issuesAndDepr;
}

// Show/Hide Loading Skeleton
function showLoading(isLoading) {
    if (isLoading) {
        elements.loadingSkeleton.classList.remove('hidden');
        elements.cardsGrid.classList.add('hidden');
        elements.emptyState.classList.add('hidden');
    } else {
        elements.loadingSkeleton.classList.add('hidden');
        elements.cardsGrid.classList.remove('hidden');
    }
}

// Clear all active search & category filters
function clearFilters() {
    elements.searchInput.value = '';
    appState.searchQuery = '';
    appState.filterType = 'all';
    
    document.querySelectorAll('.filter-tab').forEach(t => {
        t.classList.remove('active');
        if (t.dataset.type === 'all') t.classList.add('active');
    });
    
    render();
}

// Toggle release card selection
function toggleSelection(id) {
    if (appState.selectedIds.has(id)) {
        appState.selectedIds.delete(id);
    } else {
        appState.selectedIds.add(id);
    }
    
    // Render only selection-related DOM changes to prevent losing focus
    updateSelectionDOM();
}

// Select/Deselect All updates
function deselectAll() {
    appState.selectedIds.clear();
    updateSelectionDOM();
}

// Update selection visual states and floating action bar
function updateSelectionDOM() {
    // Toggle active classes on cards
    const cards = elements.cardsGrid.querySelectorAll('.update-card');
    cards.forEach(card => {
        const id = card.dataset.id;
        if (appState.selectedIds.has(id)) {
            card.classList.add('selected');
        } else {
            card.classList.remove('selected');
        }
    });

    // Update Action Bar
    const selectedCount = appState.selectedIds.size;
    elements.selectionCount.textContent = `${selectedCount} item${selectedCount === 1 ? '' : 's'} selected`;
    
    if (selectedCount > 0) {
        elements.actionBar.classList.add('visible');
    } else {
        elements.actionBar.classList.remove('visible');
    }
}

// Main Render Function
function render() {
    // Filter releases
    const filtered = appState.releases.filter(release => {
        // 1. Type Filter
        if (appState.filterType !== 'all') {
            const relType = release.type.toLowerCase();
            const currentFilter = appState.filterType;
            
            if (currentFilter === 'feature' && relType !== 'feature') return false;
            if (currentFilter === 'change' && relType !== 'change') return false;
            if (currentFilter === 'issue' && relType !== 'issue' && relType !== 'known issue' && relType !== 'fixed') return false;
            if (currentFilter === 'deprecation' && relType !== 'deprecation' && relType !== 'deprecated') return false;
        }

        // 2. Search Text Filter
        if (appState.searchQuery) {
            const textMatch = release.text.toLowerCase().includes(appState.searchQuery);
            const typeMatch = release.type.toLowerCase().includes(appState.searchQuery);
            const dateMatch = release.date.toLowerCase().includes(appState.searchQuery);
            return textMatch || typeMatch || dateMatch;
        }

        return true;
    });

    // Check empty state
    if (filtered.length === 0) {
        elements.cardsGrid.innerHTML = '';
        elements.emptyState.classList.remove('hidden');
        return;
    }

    elements.emptyState.classList.add('hidden');

    // Render cards
    elements.cardsGrid.innerHTML = filtered.map(release => {
        const isSelected = appState.selectedIds.has(release.id);
        const badgeClass = getBadgeClass(release.type);
        
        return `
            <article class="update-card ${isSelected ? 'selected' : ''}" data-id="${release.id}">
                <div class="card-checkbox-wrapper">
                    <div class="custom-checkbox" aria-label="Select update for tweeting"></div>
                </div>
                <div class="card-content-area">
                    <div class="card-header-row">
                        <div class="card-meta-left">
                            <span class="card-date">${release.date}</span>
                            <span class="type-badge ${badgeClass}">${release.type}</span>
                        </div>
                        <div class="card-actions">
                            <button class="quick-tweet-btn" data-id="${release.id}" title="Tweet this update">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                                </svg>
                                Tweet
                            </button>
                        </div>
                    </div>
                    <div class="card-body-html">${release.html}</div>
                    <div class="card-footer-row">
                        <a href="${release.link}" target="_blank" rel="noopener noreferrer" class="card-ref-link" title="Open official release notes">
                            <span>Official Release Page</span>
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>
                            </svg>
                        </a>
                    </div>
                </div>
            </article>
        `;
    }).join('');

    // Reattach Click Event Listeners to cards
    const cardElements = elements.cardsGrid.querySelectorAll('.update-card');
    cardElements.forEach(card => {
        card.addEventListener('click', (e) => {
            // Prevent selection trigger if clicking links or tweet buttons
            if (e.target.closest('a') || e.target.closest('.quick-tweet-btn')) {
                return;
            }
            toggleSelection(card.dataset.id);
        });

        // Setup click handler for inner quick tweet button
        const quickTweetBtn = card.querySelector('.quick-tweet-btn');
        if (quickTweetBtn) {
            quickTweetBtn.addEventListener('click', () => {
                tweetSingleRelease(quickTweetBtn.dataset.id);
            });
        }
    });

    updateSelectionDOM();
}

// Map Release Types to badge CSS classes
function getBadgeClass(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return 'badge-feature';
    if (t === 'change') return 'badge-change';
    if (t === 'issue' || t === 'known issue' || t === 'fixed') return 'badge-issue';
    if (t === 'deprecation' || t === 'deprecated') return 'badge-deprecation';
    return 'badge-update';
}

// Composition logic for a single Tweet
function tweetSingleRelease(id) {
    const release = appState.releases.find(r => r.id === id);
    if (!release) return;

    // Twitter allows 280 characters.
    // An URL counts as 23 characters.
    // Formatting and hashtags: " #BigQuery #GoogleCloud" (23 characters).
    // Total reserve = 23 (url) + 23 (hashtags) + 3 (spaces/formatting) = 49 characters.
    // Max characters remaining for update text: 231 characters.
    
    const prefix = `${release.type} (${release.date}): `;
    const maxTextLen = 231 - prefix.length;
    
    let text = release.text;
    if (text.length > maxTextLen) {
        text = text.substring(0, maxTextLen - 3) + '...';
    }

    const tweetText = `${prefix}${text}\n\n#BigQuery #GoogleCloud`;
    openTwitterIntent(tweetText, release.link);
}

// Composition logic for multiple selected updates
function tweetSelected() {
    if (appState.selectedIds.size === 0) return;

    const selectedReleases = appState.releases.filter(r => appState.selectedIds.has(r.id));
    
    // Sort selected releases by date (descending)
    selectedReleases.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    if (selectedReleases.length === 1) {
        tweetSingleRelease(selectedReleases[0].id);
        return;
    }

    // Compose a list summary for multiple tweets
    // Header format: "BigQuery Updates (multiple selected):"
    const header = `Google BigQuery Updates:\n`;
    const footer = `\n#BigQuery #GoogleCloud`;
    
    // Twitter reserved length = 23 (URL) + footer.length + header.length
    const link = selectedReleases[0].link; // Share link of the latest update
    const urlLength = 23;
    const reservedLength = header.length + footer.length + urlLength + 5; // 5 buffer
    const maxListLength = 280 - reservedLength;

    let listBody = '';
    let includedCount = 0;

    for (const rel of selectedReleases) {
        const itemLine = `• [${rel.type}] ${rel.text}\n`;
        // Check if adding this item exceeds the limit
        if (listBody.length + itemLine.length > maxListLength) {
            // Can't fit this item. Check if we should append a "+ X more" indicator
            break;
        }
        listBody += itemLine;
        includedCount++;
    }

    // If we couldn't fit all items, append a count indicator
    if (includedCount < selectedReleases.length) {
        const overflowText = `• ... and ${selectedReleases.length - includedCount} more updates\n`;
        
        // If overflow indicator fits, use it. Otherwise, trim listBody further
        if (listBody.length + overflowText.length <= maxListLength) {
            listBody += overflowText;
        } else {
            // Trim listBody until we can fit the overflow indicator
            while (listBody.length + overflowText.length > maxListLength && includedCount > 0) {
                const lines = listBody.split('\n');
                lines.pop(); // Empty element due to trailing \n
                lines.pop(); // Remove the last list item
                listBody = lines.join('\n') + '\n';
                includedCount--;
            }
            const updatedOverflowText = `• ... and ${selectedReleases.length - includedCount} more updates\n`;
            listBody += updatedOverflowText;
        }
    }

    const tweetText = `${header}${listBody}${footer}`;
    openTwitterIntent(tweetText, link);
}

// Opens standard Twitter Web Intent in a new tab
function openTwitterIntent(text, url) {
    const twitterUrl = new URL('https://twitter.com/intent/tweet');
    twitterUrl.searchParams.append('text', text);
    if (url) {
        twitterUrl.searchParams.append('url', url);
    }
    
    window.open(twitterUrl.toString(), '_blank', 'noopener,noreferrer');
}

// Toast Alert System
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    toast.innerHTML = `
        <span class="toast-message">${message}</span>
        <button class="toast-close" aria-label="Close message">&times;</button>
    `;
    
    elements.toastContainer.appendChild(toast);
    
    // Setup manual close click
    toast.querySelector('.toast-close').addEventListener('click', () => {
        toast.remove();
    });
    
    // Auto remove after 4.5 seconds
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse forwards';
        setTimeout(() => toast.remove(), 300);
    }, 4500);
}
