export interface RecommendationHistoryItem {
  title: string;
  author: string;
  category: string;
  description?: string;
  rating?: number;
  comment?: string;
  status: string;
}

export interface LibraryBookSummary {
  id: string;
  title: string;
  author: string;
  category: string;
  description?: string;
}

export async function recognizeBookFromImage(base64Image: string) {
  try {
    const response = await fetch("/api/recognize-book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base64Image })
    });
    if (!response.ok) {
      throw new Error("Lỗi mạng khi gọi server nhận diện ảnh bìa sách.");
    }
    return await response.json();
  } catch (err) {
    console.error("recognizeBookFromImage failed client side:", err);
    return {};
  }
}

export async function getBookRecommendations(
  history: RecommendationHistoryItem[],
  availableBooks: LibraryBookSummary[],
  interests?: string[]
) {
  try {
    const response = await fetch("/api/recommendations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ history, availableBooks, interests })
    });
    if (!response.ok) {
      throw new Error("Lỗi mạng khi gọi server đề xuất sách thông minh.");
    }
    return await response.json();
  } catch (err) {
    console.error("getBookRecommendations failed client side:", err);
    return [];
  }
}

export async function searchBooksWithAi(
  query: string,
  availableBooks: LibraryBookSummary[]
) {
  try {
    const response = await fetch("/api/ai-book-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, availableBooks })
    });
    if (!response.ok) {
      throw new Error("Lỗi mạng khi gọi server tìm kiếm sách AI.");
    }
    return await response.json();
  } catch (err) {
    console.error("searchBooksWithAi failed client side:", err);
    return { message: "Có lỗi xảy ra khi kết nối máy chủ Tìm kiếm AI.", suggestions: [] };
  }
}

