import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Initialize Gemini client on server-side with hard requirement validation
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    console.warn("WARNING: GEMINI_API_KEY environment variable is not set. Chatbot will return warnings.");
  }

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey || "MOCK_KEY_FOR_BUILD",
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // Chatbot inquiry API route
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, history, context } = req.body;
      
      if (!message) {
        res.status(400).json({ error: "Tin nhắn không được để trống." });
        return;
      }

      if (!geminiApiKey) {
        res.json({ 
          text: "⚠️ **Cảnh báo từ hệ thống:** Chưa cấu hình `GEMINI_API_KEY` trong Settings > Secrets. Hãy thêm API key để kích hoạt đầy đủ khả năng của Trợ lý Ảo Thư viện.\n\nNhưng tôi có thể trả lời nhanh dựa trên thông tin sẵn có: Giờ mở cửa thư viện từ 7:30 đến 17:00 (Thứ 2 - Thứ 6) và 8:00 - 11:30 (Thứ 7). Học sinh thường mượn tối đa 3 cuốn trong 14 ngày, VIP mượn 5 cuốn trong 21 ngày." 
        });
        return;
      }

      // System instruction setting library domain context
      const systemInstruction = `
Bạn là "Thủ thư AI" - trợ lý ảo học thuật thông minh, vô cùng dễ mến và chu đáo trực thuộc thư viện số trường học, trả lời hoàn toàn bằng tiếng Việt.
Nhiệm vụ của bạn là giải đáp tất cả thắc mắc của bạn đọc (học sinh, giáo viên) một cách nhanh chóng, chính xác và truyền cảm hứng đọc sách.

📜 QUY ĐỊNH THƯ VIỆN & THỜI GIAN HOẠT ĐỘNG:
- Thời gian mở cửa: Thứ Hai đến Thứ Sáu, sáng từ 7:30 đến chiều 17:00 liên tục. Thứ Bảy mở cửa buổi sáng từ 8:00 đến 11:30. Chủ nhật và các ngày lễ Tết đóng cửa.
- Quy chuẩn mượn sách: Học sinh thông thường được mượn tối đa 3 cuốn sách trong thời hạn 14 ngày. Học sinh xuất sắc hoặc có đóng góp lớn sẽ được nâng hạng lên tài khoản VIP, mượn tối đa 5 cuốn sách trong 21 ngày.
- Gia hạn sách: Bạn đọc có thể thực hiện gia hạn thêm tối đa 7 ngày trực tuyến qua hệ thống hoặc trực tiếp tại quầy thủ thư trước khi sách hết hạn.
- Đổi điểm thưởng (Reading Points) lấy huy hiệu: Điểm tích lũy nhận được thông qua việc chăm chỉ mượn sách (+10đ mỗi cuốn), viết báo cáo thu hoạch/đánh giá sách chất lượng thành công (+50đ). Điểm dùng để mở khóa các "Huy hiệu thành tích" danh giá và phần thưởng cuối học kỳ.

📊 THÔNG TIN BỔ SUNG TRỰC TIẾP TỪ HỆ THỐNG (DÙNG ĐỂ TRẢ LỜI CÁ CHÂN THỰC):
${context ? JSON.stringify(context, null, 2) : "Không tìm thấy dữ liệu bổ sung."}

Hãy tuân thủ nghiêm ngặt các tiêu chuẩn ngôn ngữ:
1. Trả lời trực tiếp, đầy đủ, ngắn gọn (trong khoảng 100 đến 250 từ).
2. Trình bày bài bản nâng cao trải nghiệm đọc bằng cách tận dụng định dạng Markdown phong phú (sử dụng in đậm, in nghiêng, gạch đầu dòng, emoji tinh tế).
3. Luôn giữ thái độ niềm nở, khuyến khích học sinh nuôi dưỡng đam mê học tập. Xưng hô: xưng "Thư viện" hoặc "Thủ thư AI", và gọi người dùng là "bạn", "cậu" hoặc "bạn đọc".
`;

      const contents = [];
      
      // Map previous history to models' expect system
      if (history && Array.isArray(history)) {
        history.forEach((chat: any) => {
          if (chat.role === "user" || chat.role === "model") {
            contents.push({
              role: chat.role,
              parts: [{ text: chat.text || "" }]
            });
          }
        });
      }

      // Add actual current message
      contents.push({
        role: "user",
        parts: [{ text: message }]
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents,
        config: {
          systemInstruction,
          temperature: 0.6,
        }
      });

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Gemini API Error in server.ts:", error);
      res.status(500).json({ error: error.message || "Lỗi xử lý yêu cầu phía máy chủ." });
    }
  });

  // Recommendations API route
  app.post("/api/recommendations", async (req, res) => {
    try {
      const { history, interests, availableBooks } = req.body;

      if (!geminiApiKey) {
        // Safe fallback recommendations when API Key is missing or default
        const defaultRecs = [
          {
            title: availableBooks?.[0]?.title || "Đất rừng phương Nam",
            author: availableBooks?.[0]?.author || "Đoàn Giỏi",
            reason: "Dựa trên sở thích khám phá văn học Việt Nam và dòng sách văn học dồi dào lòng yêu quê hương đất nước."
          },
          {
            title: availableBooks?.[1]?.title || "Tắt đèn",
            author: availableBooks?.[1]?.author || "Ngô Tất Tố",
            reason: "Đề xuất dựa trên sở thích tìm hiểu các tác phẩm văn học hiện thực kinh điển giáo dục giàu ý chí vươn lên."
          }
        ];
        res.json(defaultRecs);
        return;
      }

      const historyStr = (history || []).map((h: any) => 
        `- ${h.title} | Tác giả: ${h.author || ''} | Thể loại: ${h.category || ''} | Đọc xong: ${h.status || ''} ${h.rating ? `| Đánh giá: ${h.rating}/5` : ''}`
      ).join("\n");

      const interestsStr = (interests || []).join(", ");

      const catalogStr = (availableBooks || []).map((b: any) => 
        `- ${b.title} | ${b.author} | Thể loại: ${b.category} | Mô tả: ${b.description?.substring(0, 100) || ''}...`
      ).join("\n");

      const prompt = `Bạn là Trợ lý Thủ thư thông minh AI của trường học, trả lời bằng tiếng Việt. Hãy phân tích lịch sử đọc sách và chủ đề sở thích của bạn đọc để đưa ra danh sách tối đa 5 gợi ý sách được cá nhân hóa tinh tế nhất từ danh mục sách hiện có của thư viện.

Sở thích / Chủ đề quan tâm của người dùng:
${interestsStr || "Chưa lựa chọn sở thích cụ thể"}

Lịch sử mượn / đọc sách và phản hồi của người dùng:
${historyStr || "Chưa có lịch sử mượn sách"}

Danh mục sách hiện có trong thư viện:
${catalogStr}

Hãy chọn giới hạn 5 tác phẩm trong danh mục phù hợp nhất dựa trên lịch sử và sở thích của người học.
Thời hạn trả về: Trả về một mảng JSON các đối tượng. Mỗi đối tượng phải chứa chính xác các thuộc tính sau:
- "title": Tên sách chính xác từ danh mục sách được cung cấp.
- "author": Tên tác giả của cuốn sách đó.
- "reason": Lý do đề xuất thuyết phục, thân mật, hướng nghiệp và học thuật, lý giải xem tác phẩm này khơi gợi cảm hứng hay bổ sung gì cho bạn đọc.

Ví dụ định dạng trả về:
[{"title": "Tên sách", "author": "Tên tác giả", "reason": "Lý do gợi ý..."}]
Hãy bảo đảm kết quả trả về là biểu diễn JSON hợp lệ của mảng này. Không bao gồm các dòng giải thích hay ký tự định dạng codeblock lộn xộn.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.7,
        }
      });

      const responseText = response.text?.trim() || "[]";
      let recs = [];
      try {
        recs = JSON.parse(responseText);
      } catch (parseErr) {
        const cleanText = responseText.replace(/```json|```/g, "").trim();
        recs = JSON.parse(cleanText);
      }

      res.json(recs);
    } catch (error: any) {
      console.error("Recommendations API Error:", error);
      res.status(500).json({ error: error.message || "Lỗi xử lý yêu cầu gợi ý sách học thuật." });
    }
  });

  // AI Natural Language Book Search and Advice endpoint
  app.post("/api/ai-book-search", async (req, res) => {
    try {
      const { query: searchQuery, availableBooks } = req.body;

      if (!searchQuery) {
        res.status(400).json({ error: "Lỗi: Không tìm thấy nội dung tìm kiếm." });
        return;
      }

      if (!geminiApiKey) {
        // Fallback search mock matching criteria
        const queryLower = searchQuery.toLowerCase();
        const matched = (availableBooks || []).filter((b: any) => 
          b.title.toLowerCase().includes(queryLower) || 
          b.author.toLowerCase().includes(queryLower) ||
          b.category.toLowerCase().includes(queryLower)
        ).slice(0, 3).map((b: any) => ({
          title: b.title,
          author: b.author,
          explanation: `Phù hợp với từ khóa "${searchQuery}" của bạn nhờ nội dung và thể loại tương đồng.`
        }));

        if (matched.length === 0 && availableBooks && availableBooks.length > 0) {
          matched.push({
            title: availableBooks[0].title,
            author: availableBooks[0].author,
            explanation: `Đề xuất ngẫu nhiên vì chưa cấu hình API Key và không tìm thấy kết quả khớp chính xác cho "${searchQuery}".`
          });
        }

        res.json({
          message: `💡 Chào bạn học sinh thân mến! Đây là kết quả trả về tạm thời dựa trên phân tích từ khóa khi chưa cấu hình Gemini API Key. Khi có API Key, Thủ thư AI sẽ phân tích ngữ nghĩa cực kỳ sâu sắc hơn cho bạn nhé! Bạn đang tìm kiếm: "${searchQuery}"`,
          suggestions: matched
        });
        return;
      }

      const catalogStr = (availableBooks || []).map((b: any) => 
        `- Id: ${b.id} | Tiêu đề: ${b.title} | Tác giả: ${b.author} | Thể loại: ${b.category} | Ưu tiên Độ tuổi: ${b.ageGroup || 'Tất cả'} | Mô tả: ${b.description?.substring(0, 120) || ''}...`
      ).join("\n");

      const prompt = `Bạn là Thủ thư AI thông thái, tận tâm, ngọt ngào của trường học Việt Nam. Một bạn học sinh đang sử dụng thanh tìm kiếm nâng cao của thư viện và nhập câu hỏi/yêu cầu tìm kiếm bằng ngôn ngữ tự nhiên:
"${searchQuery}"

Dưới đây là danh sách sách hiện có trong cơ sở dữ liệu của thư viện trường ta:
${catalogStr}

Nhiệm vụ của bạn:
1. Đọc kỹ và phân tích nhu cầu, mong muốn, hoặc chủ đề tiềm ẩn từ yêu cầu tìm kiếm của học sinh.
2. Từ danh sách sách hiện có ở trên, hãy tìm ra tối đa 4 cuốn sách phù hợp nhất, kể cả khi tên sách không chứa trực tiếp từ khóa, nhưng nội dung hoặc thể loại của nó đáp ứng đúng mong mỏi của học sinh.
3. Viết một lời phản hồi chân thành, ấm áp, định hướng học tập bằng tiếng Việt gửi tới em học sinh đó (lời nhắn ngắn khoảng 2-3 câu).
4. Định dạng phản hồi chính xác dưới dạng JSON có cấu trúc sau:
{
  "message": "Lời khuyên/phản hồi thân mật ngọt ngào của Thủ thư AI dành cho học sinh về chủ đề này...",
  "suggestions": [
    {
      "id": "Id của sách từ danh mục",
      "title": "Tiêu đề chính xác của sách",
      "author": "Tác giả của sách",
      "explanation": "Lời giải thích ngắn gọn, xúc tích (1-2 câu) tại sao cuốn sách này là lựa chọn tuyệt vời cho nội dung tìm kiếm của học sinh."
    }
  ]
}

Bảo đảm kết quả trả về là mã JSON hợp lệ. Đừng bọc lộn xộn các ký tự ngoài JSON.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.7,
        }
      });

      const responseText = response.text?.trim() || "{}";
      let result = { message: "", suggestions: [] };
      try {
        result = JSON.parse(responseText);
      } catch (e) {
        const cleanText = responseText.replace(/```json|```/g, "").trim();
        result = JSON.parse(cleanText);
      }

      res.json(result);
    } catch (error: any) {
      console.error("AI Book Search Error:", error);
      res.status(500).json({ error: error.message || "Lỗi xử lý yêu cầu tìm kiếm AI phía máy chủ." });
    }
  });

  // Image Recognition API route
  app.post("/api/recognize-book", async (req, res) => {
    try {
      const { base64Image } = req.body;
      if (!base64Image) {
        res.status(400).json({ error: "Ảnh base64 không tồn tại." });
        return;
      }

      if (!geminiApiKey) {
        res.json({
          title: "Sách mới nhận diện",
          author: "Tác giả nhận diện",
          publisher: "NXB Giáo Dục",
          publishYear: "2024",
          description: "💡 Chưa cấu hình API key trong Settings > Secrets để phân tích ảnh hoàn thiện. Đây là kết quả mẫu.",
          category: "Văn học",
          ageGroup: "Tất cả"
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [
          {
            parts: [
              { inlineData: { mimeType: "image/jpeg", data: base64Image } },
              { text: "Hãy phân tích ảnh bìa sách này và trích xuất các thông tin chi tiết. Trả về JSON với các trường: title (tên sách), author (tác giả), publisher (nhà xuất bản), publishYear (năm xuất bản), description (mô tả ngắn), category (thể loại), ageGroup (độ tuổi phù hợp: 'Mầm non', 'Tiểu học', 'Trung học cơ sở', 'Trung học phổ thông', hoặc 'Tất cả'). Nếu không chắc chắn, hãy để trống trường đó." }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json"
        }
      });

      const text = response.text?.trim() || "{}";
      const cleanText = text.replace(/```json|```/g, "").trim();
      res.json(JSON.parse(cleanText));
    } catch (error: any) {
      console.error("Recognize Book API Error:", error);
      res.status(500).json({ error: error.message || "Lỗi phân tích hình ảnh bìa sách số." });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server starting on http://0.0.0.0:${PORT}`);
  });
}

startServer();
