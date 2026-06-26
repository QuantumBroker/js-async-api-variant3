// Логіка додатка для пошуку фільмів (Movie Search App)

// Конфігурація API (Використовуємо відкритий демонстраційний ключ OMDb API)
const API_KEY = "f9c0b1c6"; // Якщо ключ застарів, можна вставити свій безкоштовний ключ
const BASE_URL = "https://www.omdbapi.com/";

// Стан додатка (State)
let currentQuery = "Batman"; // Початковий пошуковий запит
let currentPage = 1;
let isLoading = false;
let hasMoreData = true;
let isWatchlistMode = false;

// Елементи інтерфейсу (DOM Elements)
const searchInput = document.getElementById("searchInput");
const autocompleteResults = document.getElementById("autocompleteResults");
const yearFilter = document.getElementById("yearFilter");
const toggleWatchlistBtn = document.getElementById("toggleWatchlistBtn");
const moviesGrid = document.getElementById("moviesGrid");
const movieDetailsContainer = document.getElementById("movieDetailsContainer");
const skeletonLoader = document.getElementById("skeletonLoader");
const errorMessage = document.getElementById("errorMessage");
const sectionTitle = document.getElementById("sectionTitle");

/**
 * Отримання списку фільмів за назвою та сторінкою (Async/Await)
 */
async function fetchMovies(title, page = 1, year = "") {
    try {
        let url = `${BASE_URL}?apikey=${API_KEY}&s=${encodeURIComponent(title)}&page=${page}`;
        if (year) {
            url += `&y=${year}`;
        }

        const response = await fetch(url);
        if (!response.ok) throw new Error("Помилка з'єднання з сервером");

        const data = await response.json();
        
        if (data.Response === "True") {
            return { movies: data.Search, totalResults: parseInt(data.totalResults) };
        } else {
            return { movies: [], totalResults: 0, error: data.Error };
        }
    } catch (err) {
        showError(err.message);
        return { movies: [], totalResults: 0 };
    }
}

/**
 * Отримання детальної інформації про фільм за його ID
 */
async function fetchMovieDetails(imdbID) {
    try {
        const response = await fetch(`${BASE_URL}?apikey=${API_KEY}&i=${imdbID}&plot=full`);
        if (!response.ok) throw new Error("Не вдалося завантажити деталі фільму");
        return await response.json();
    } catch (err) {
        console.error(err);
        return null;
    }
}

/**
 * Рендеринг карток фільмів у сітку
 */
function renderMovies(movies, append = false) {
    if (!append) moviesGrid.innerHTML = "";
    
    if (movies.length === 0 && !append) {
        moviesGrid.innerHTML = "<p>Фільмів не знайдено</p>";
        return;
    }

    movies.forEach(movie => {
        const poster = movie.Poster !== "N/A" ? movie.Poster : "https://via.placeholder.com/300x450?text=No+Poster";
        const card = document.createElement("div");
        card.className = "movie-card";
        card.innerHTML = `
            <img src="${poster}" alt="${movie.Title}" loading="lazy">
            <div class="movie-info">
                <h3>${movie.Title}</h3>
                <p>${movie.Year} (${movie.Type})</p>
            </div>
        `;
        card.addEventListener("click", () => loadAndDisplayDetails(movie.imdbID));
        moviesGrid.appendChild(card);
    });
}

/**
 * Завантаження та відображення детального блоку фільму
 */
async function loadAndDisplayDetails(imdbID) {
    movieDetailsContainer.classList.add("hidden");
    const movie = await fetchMovieDetails(imdbID);
    if (!movie) return;

    const poster = movie.Poster !== "N/A" ? movie.Poster : "https://via.placeholder.com/300x450?text=No+Poster";
    
    // Перевірка наявності у Watchlist
    const watchlist = getWatchlist();
    const isSaved = watchlist.some(m => m.imdbID === imdbID);

    movieDetailsContainer.innerHTML = `
        <img src="${poster}" alt="${movie.Title}">
        <div class="details-info">
            <h2>${movie.Title} (${movie.Year})</h2>
            <p><strong>Рейтинг IMDB:</strong> ⭐ ${movie.imdbID !== "N/A" ? movie.imdbRating : "Немає"}</p>
            <p><strong>Актори:</strong> ${movie.Actors}</p>
            <p><strong>Жанр:</strong> ${movie.Genre}</p>
            <p><strong>Опис:</strong> ${movie.Plot}</p>
            <button id="watchlistActionBtn" class="btn" style="background-color: ${isSaved ? '#444' : '#e50914'}">
                ${isSaved ? 'Видалити зі списку' : 'Додати до списку відстеження'}
            </button>
        </div>
    `;

    document.getElementById("watchlistActionBtn").addEventListener("click", () => {
        toggleWatchlist(movie);
        loadAndDisplayDetails(imdbID); // Перерендер деталей для оновлення кнопки
        if (isWatchlistMode) displayWatchlist(); // Якщо ми в режимі списку відстеження, оновити сітку
    });

    movieDetailsContainer.classList.remove("hidden");
    movieDetailsContainer.scrollIntoView({ behavior: "smooth" });
}

/**
 * Завантаження першої сторінки або наступних сторінок (Infinite Scroll)
 */
async function loadInitialMovies(query, append = false) {
    if (isLoading) return;
    isLoading = true;
    errorMessage.classList.add("hidden");
    skeletonLoader.classList.remove("hidden");

    if (!append) {
        currentPage = 1;
        hasMoreData = true;
    }

    const year = yearFilter.value;
    const { movies, totalResults, error } = await fetchMovies(query, currentPage, year);
    
    skeletonLoader.classList.add("hidden");
    isLoading = false;

    if (error && !append) {
        showError(error);
        moviesGrid.innerHTML = "";
        hasMoreData = false;
        return;
    }

    renderMovies(movies, append);

    if (moviesGrid.children.length >= totalResults || movies.length === 0) {
        hasMoreData = false;
    }
}

/**
 * Реалізація Debounce для оптимізації пошукових запитів
 */
function debounce(fn, delay) {
    let timeoutId;
    return function(...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => fn.apply(this, args), delay);
    };
}

// Обробка введення тексту пошуку з Debounce на 500мс
const handleSearchInput = debounce(async (e) => {
    const query = e.target.value.trim();
    if (query.length < 3) {
        autocompleteResults.classList.add("hidden");
        return;
    }

    currentQuery = query;
    isWatchlistMode = false;
    sectionTitle.textContent = `Результати пошуку: "${query}"`;

    // Автокомпліт: завантажуємо дані для випадаючого списку
    const { movies } = await fetchMovies(query, 1, yearFilter.value);
    if (movies && movies.length > 0) {
        autocompleteResults.innerHTML = "";
        movies.slice(0, 5).forEach(movie => {
            const item = document.createElement("div");
            item.className = "autocomplete-item";
            item.textContent = `${movie.Title} (${movie.Year})`;
            item.addEventListener("click", () => {
                searchInput.value = movie.Title;
                currentQuery = movie.Title;
                autocompleteResults.classList.add("hidden");
                loadInitialMovies(currentQuery, false);
                loadAndDisplayDetails(movie.imdbID);
            });
            autocompleteResults.appendChild(item);
        });
        autocompleteResults.classList.remove("hidden");
    } else {
        autocompleteResults.classList.add("hidden");
    }

    loadInitialMovies(currentQuery, false);
}, 500);

/**
 * Логіка роботи з LocalStorage (Watchlist)
 */
function getWatchlist() {
    return JSON.parse(localStorage.getItem("watchlist")) || [];
}

function toggleWatchlist(movie) {
    let watchlist = getWatchlist();
    const index = watchlist.findIndex(m => m.imdbID === movie.imdbID);
    
    if (index > -1) {
        watchlist.splice(index, 1);
    } else {
        watchlist.push({
            imdbID: movie.imdbID,
            Title: movie.Title,
            Year: movie.Year,
            Poster: movie.Poster,
            Type: movie.Type
        });
    }
    localStorage.setItem("watchlist", JSON.stringify(watchlist));
}

function displayWatchlist() {
    isWatchlistMode = true;
    sectionTitle.textContent = "Мій список відстеження (LocalStorage)";
    const watchlist = getWatchlist();
    renderMovies(watchlist, false);
    hasMoreData = false; // Вимикаємо нескінченний скролл у списку обраного
}

/**
 * Обробка помилок
 */
function showError(msg) {
    errorMessage.textContent = `Помилка: ${msg}`;
    errorMessage.classList.remove("hidden");
}

// Перевірка скролу для Infinite Scroll
window.addEventListener("scroll", () => {
    if (isWatchlistMode || !hasMoreData || isLoading) return;

    if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 200) {
        currentPage++;
        loadInitialMovies(currentQuery, true);
    }
});

// Закриття автокомпліту при кліку в будь-якому місці екрану
document.addEventListener("click", (e) => {
    if (e.target !== searchInput) {
        autocompleteResults.classList.add("hidden");
    }
});

// Слухачі подій інтерфейсу
searchInput.addEventListener("input", handleSearchInput);
yearFilter.addEventListener("change", () => {
    if (!isWatchlistMode) loadInitialMovies(currentQuery, false);
});
toggleWatchlistBtn.addEventListener("click", () => {
    if (isWatchlistMode) {
        isWatchlistMode = false;
        sectionTitle.textContent = "Популярні результати";
        loadInitialMovies(currentQuery, false);
    } else {
        displayWatchlist();
    }
});

// Початкове завантаження при старті додатка
loadInitialMovies(currentQuery, false);