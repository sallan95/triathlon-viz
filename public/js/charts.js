// Chart instances
let splitChart = null;
let positionChart = null;

// Data cache
let allResults = [];
let filteredResults = [];
let selectedAthleteIndex = -1;

// Initialize when on race page
document.addEventListener('DOMContentLoaded', function() {
  if (window.raceConfig) {
    loadRaceData();
    setupEventListeners();
  }
});

// Load race data from API
async function loadRaceData(filters = {}) {
  const { raceId, eventId } = window.raceConfig;

  try {
    let url = `/api/race/${raceId}/event/${eventId}/results?perPage=1000`;
    if (filters.ageGroup && filters.ageGroup !== 'all') {
      url += `&ageGroup=${encodeURIComponent(filters.ageGroup)}`;
    }
    if (filters.gender && filters.gender !== 'all') {
      url += `&gender=${filters.gender}`;
    }

    const response = await fetch(url);
    const data = await response.json();

    if (data.error) {
      showError(data.error);
      return;
    }

    allResults = data.results || [];
    filteredResults = [...allResults];

    // Apply client-side search filter
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      filteredResults = filteredResults.filter(r =>
        `${r.firstName} ${r.lastName}`.toLowerCase().includes(searchLower)
      );
    }

    selectedAthleteIndex = -1;
    updateStats(data.stats);
    updateLeaderboard(filteredResults);
    updateCharts(filteredResults);

  } catch (error) {
    console.error('Failed to load race data:', error);
    showError('Failed to load race data');
  }
}

// Update stats cards
function updateStats(stats) {
  if (!stats) return;

  document.getElementById('statFinishers').textContent = stats.totalFinishers || '--';
  document.getElementById('statAvgTime').textContent = stats.avgFinishTime || '--:--';
  document.getElementById('statMale').textContent = stats.genderCounts?.M || '--';
  document.getElementById('statFemale').textContent = stats.genderCounts?.F || '--';
}

// Update leaderboard table
function updateLeaderboard(results) {
  const tbody = document.getElementById('leaderboardBody');
  const countBadge = document.getElementById('resultCount');

  countBadge.textContent = `${results.length} results`;

  if (results.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5 text-muted">
          No results found
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = results.map((r, idx) => `
    <tr data-index="${idx}" class="result-row ${idx === selectedAthleteIndex ? 'table-primary' : ''}">
      <td><strong>${r.place}</strong></td>
      <td>${escapeHtml(r.firstName)} ${escapeHtml(r.lastName)}</td>
      <td>${r.age || '--'}</td>
      <td>${r.gender || '--'}</td>
      <td>${r.swimTime}</td>
      <td>${r.t1Time}</td>
      <td>${r.bikeTime}</td>
      <td>${r.t2Time}</td>
      <td>${r.runTime}</td>
      <td><strong>${r.totalTime}</strong></td>
    </tr>
  `).join('');

  // Add click handlers
  tbody.querySelectorAll('.result-row').forEach(row => {
    row.addEventListener('click', () => {
      const idx = parseInt(row.dataset.index);
      highlightAthlete(idx);
    });
  });
}

// Update all charts
function updateCharts(results) {
  updateSplitChart(results);
  updatePositionChart(results);
}

// Format seconds to MM:SS or HH:MM:SS
function formatSecondsToTime(seconds) {
  if (!seconds || seconds === 0) return '--:--';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Split time stacked bar chart
function updateSplitChart(results) {
  const ctx = document.getElementById('splitChart');
  if (!ctx) return;

  // Get top 20 with valid split data
  let top20 = results
    .filter(r => r.swimSeconds && r.bikeSeconds && r.runSeconds)
    .slice(0, 20);

  // Find if selected athlete is in top 20
  const selectedAthlete = selectedAthleteIndex >= 0 ? filteredResults[selectedAthleteIndex] : null;
  let selectedInChart = -1;

  if (selectedAthlete && selectedAthlete.swimSeconds && selectedAthlete.bikeSeconds && selectedAthlete.runSeconds) {
    selectedInChart = top20.findIndex(r =>
      r.firstName === selectedAthlete.firstName &&
      r.lastName === selectedAthlete.lastName &&
      r.place === selectedAthlete.place
    );

    // Add selected athlete if not in top 20
    if (selectedInChart === -1) {
      top20.push(selectedAthlete);
      selectedInChart = top20.length - 1;
    }
  }

  if (splitChart) {
    splitChart.destroy();
  }

  // Create background colors with highlight for selected athlete
  const swimColors = top20.map((_, i) => i === selectedInChart ? '#ffc107' : '#0d6efd');
  const t1Colors = top20.map((_, i) => i === selectedInChart ? '#ffdb4d' : '#6c757d');
  const bikeColors = top20.map((_, i) => i === selectedInChart ? '#ffc107' : '#198754');
  const t2Colors = top20.map((_, i) => i === selectedInChart ? '#ffdb4d' : '#6c757d');
  const runColors = top20.map((_, i) => i === selectedInChart ? '#ffc107' : '#dc3545');

  // Border for selected athlete
  const borderWidths = top20.map((_, i) => i === selectedInChart ? 3 : 0);
  const borderColors = top20.map((_, i) => i === selectedInChart ? '#000' : 'transparent');

  splitChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: top20.map(r => `${r.firstName} ${r.lastName.charAt(0)}.`),
      datasets: [
        {
          label: 'Swim',
          data: top20.map(r => r.swimSeconds),
          backgroundColor: swimColors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        },
        {
          label: 'T1',
          data: top20.map(r => r.t1Seconds || 0),
          backgroundColor: t1Colors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        },
        {
          label: 'Bike',
          data: top20.map(r => r.bikeSeconds),
          backgroundColor: bikeColors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        },
        {
          label: 'T2',
          data: top20.map(r => r.t2Seconds || 0),
          backgroundColor: t2Colors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        },
        {
          label: 'Run',
          data: top20.map(r => r.runSeconds),
          backgroundColor: runColors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: function(context) {
              const seconds = context.raw;
              return `${context.dataset.label}: ${formatSecondsToTime(seconds)}`;
            }
          }
        },
        legend: {
          position: 'bottom'
        }
      },
      scales: {
        x: {
          stacked: true,
          ticks: {
            maxRotation: 45,
            minRotation: 45
          }
        },
        y: {
          stacked: true,
          title: {
            display: true,
            text: 'Time'
          },
          ticks: {
            callback: function(value) {
              return formatSecondsToTime(value);
            }
          }
        }
      }
    }
  });
}

// Position timeline chart
function updatePositionChart(results) {
  const ctx = document.getElementById('positionChart');
  if (!ctx) return;

  // Get top 10 with position data
  let chartAthletes = results
    .filter(r => r.swimPlace && r.bikePlace)
    .slice(0, 10);

  // Check if selected athlete should be added
  const selectedAthlete = selectedAthleteIndex >= 0 ? filteredResults[selectedAthleteIndex] : null;
  let selectedInChart = -1;

  if (selectedAthlete && selectedAthlete.swimPlace && selectedAthlete.bikePlace) {
    selectedInChart = chartAthletes.findIndex(r =>
      r.firstName === selectedAthlete.firstName &&
      r.lastName === selectedAthlete.lastName &&
      r.place === selectedAthlete.place
    );

    // Add selected athlete if not in top 10
    if (selectedInChart === -1) {
      chartAthletes.push(selectedAthlete);
      selectedInChart = chartAthletes.length - 1;
    }
  }

  if (positionChart) {
    positionChart.destroy();
  }

  const colors = [
    '#0d6efd', '#198754', '#dc3545', '#ffc107', '#0dcaf0',
    '#6f42c1', '#fd7e14', '#20c997', '#6c757d', '#d63384',
    '#ff6b6b' // Extra color for selected athlete if added
  ];

  positionChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: ['Swim', 'T1', 'Bike', 'T2', 'Run', 'Finish'],
      datasets: chartAthletes.map((r, i) => {
        const isSelected = i === selectedInChart;
        return {
          label: `${r.firstName} ${r.lastName.charAt(0)}.`,
          data: [
            r.swimPlace,
            r.t1Place || r.swimPlace,
            r.bikePlace,
            r.t2Place || r.bikePlace,
            r.runPlace,
            r.place
          ],
          borderColor: isSelected ? '#ffc107' : colors[i % colors.length],
          backgroundColor: (isSelected ? '#ffc107' : colors[i % colors.length]) + '33',
          borderWidth: isSelected ? 4 : 2,
          pointRadius: isSelected ? 6 : 3,
          pointBackgroundColor: isSelected ? '#ffc107' : colors[i % colors.length],
          fill: false,
          tension: 0.3,
          order: isSelected ? 0 : 1 // Selected line drawn on top
        };
      })
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: function(context) {
              return `${context.dataset.label}: Position ${context.raw}`;
            }
          }
        },
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 12
          }
        }
      },
      scales: {
        y: {
          reverse: true,
          title: {
            display: true,
            text: 'Position'
          },
          ticks: {
            stepSize: 1
          }
        }
      }
    }
  });
}

// Highlight athlete in all charts
function highlightAthlete(index) {
  const athlete = filteredResults[index];
  if (!athlete) return;

  // Toggle selection - if clicking same athlete, deselect
  if (selectedAthleteIndex === index) {
    selectedAthleteIndex = -1;
  } else {
    selectedAthleteIndex = index;
  }

  // Update leaderboard highlighting
  document.querySelectorAll('.result-row').forEach(row => {
    row.classList.remove('table-primary');
  });

  if (selectedAthleteIndex >= 0) {
    const row = document.querySelector(`[data-index="${selectedAthleteIndex}"]`);
    if (row) {
      row.classList.add('table-primary');
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // Update charts with highlighting
  updateSplitChart(filteredResults);
  updatePositionChart(filteredResults);
}

// Setup event listeners
function setupEventListeners() {
  // Apply filters button
  document.getElementById('applyFilters')?.addEventListener('click', () => {
    const filters = {
      search: document.getElementById('athleteSearch').value.trim(),
      ageGroup: document.getElementById('ageGroupFilter').value,
      gender: document.getElementById('genderFilter').value
    };
    loadRaceData(filters);
  });

  // Enter key on search
  document.getElementById('athleteSearch')?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      document.getElementById('applyFilters').click();
    }
  });

  // Sortable columns
  document.querySelectorAll('.sortable').forEach(th => {
    th.style.cursor = 'pointer';
    th.addEventListener('click', () => {
      const sortKey = th.dataset.sort;
      sortResults(sortKey);
    });
  });
}

// Sort results
let currentSort = { key: 'place', asc: true };

function sortResults(key) {
  if (currentSort.key === key) {
    currentSort.asc = !currentSort.asc;
  } else {
    currentSort.key = key;
    currentSort.asc = true;
  }

  filteredResults.sort((a, b) => {
    let valA, valB;

    switch (key) {
      case 'place':
        valA = a.place;
        valB = b.place;
        break;
      case 'name':
        valA = `${a.firstName} ${a.lastName}`.toLowerCase();
        valB = `${b.firstName} ${b.lastName}`.toLowerCase();
        return currentSort.asc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      case 'swim':
        valA = a.swimSeconds || 999999;
        valB = b.swimSeconds || 999999;
        break;
      case 'bike':
        valA = a.bikeSeconds || 999999;
        valB = b.bikeSeconds || 999999;
        break;
      case 'run':
        valA = a.runSeconds || 999999;
        valB = b.runSeconds || 999999;
        break;
      case 'total':
        valA = a.totalSeconds || 999999;
        valB = b.totalSeconds || 999999;
        break;
      default:
        return 0;
    }

    return currentSort.asc ? valA - valB : valB - valA;
  });

  updateLeaderboard(filteredResults);

  // Update sort indicator
  document.querySelectorAll('.sortable').forEach(th => {
    th.innerHTML = th.innerHTML.replace(/ ▲| ▼/g, '');
    if (th.dataset.sort === key) {
      th.innerHTML += currentSort.asc ? ' ▲' : ' ▼';
    }
  });
}

// Utility functions
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatMinutes(mins) {
  if (!mins || mins === 0) return '--:--';
  const hours = Math.floor(mins / 60);
  const minutes = Math.floor(mins % 60);
  const seconds = Math.round((mins % 1) * 60);
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function showError(message) {
  const tbody = document.getElementById('leaderboardBody');
  if (tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5">
          <div class="alert alert-danger mb-0">
            <i class="bi bi-exclamation-triangle"></i> ${escapeHtml(message)}
          </div>
        </td>
      </tr>
    `;
  }
}
