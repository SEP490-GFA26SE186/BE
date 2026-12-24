import { env } from '../config/index.js';
import storiesPaths from './paths/stories.paths.js';
import specialistPaths from './paths/specialist.paths.js';
import monitoringPaths from './paths/monitoring.paths.js';
import adminPaths from './paths/admin.paths.js';
import reviewsPaths from './paths/reviews.paths.js';
import checkpointReviewPaths from './paths/checkpointReview.paths.js';
import eqReportPaths from './paths/eqReport.paths.js';

const swaggerSpec = {
  openapi: '3.0.0',
  info: {
    title: 'StoryWeaver AI - API Documentation',
    version: '1.0.0',
    description: `
**StoryWeaver AI** - Nền tảng sáng tác truyện tương tác cá nhân hóa và giáo dục trí tuệ cảm xúc (EQ) cho trẻ em.
API Backend cung cấp đầy đủ các chức năng quản lý tài khoản phụ huynh, bảo mật chế độ trẻ em (Kid Mode PIN & Session), xác thực email, và lưu dữ liệu trên PostgreSQL.

### Bảng Phân Quyền Truy Cập (Role-Based Access Control - RBAC)
Mỗi API endpoint đều được chú thích rõ vai trò và điều kiện truy cập:
- **[Public]**: Không yêu cầu đăng nhập. Bất kỳ ai cũng có thể truy cập (Health check, Login, Register, Xem danh mục EQ, Duyệt kịch bản mẫu...).
- **[Parent]**: Yêu cầu xác thực tài khoản Phụ huynh (\`parent\`, \`specialist\`, \`admin\`) qua Bearer Access Token.
- **[Kid Session | Parent]**: Dành cho phiên đọc Chế độ Trẻ em (\`kid_session\` token) hoặc tài khoản Phụ huynh.
- **[Specialist | Admin]**: Dành cho Chuyên gia sư phạm và Quản trị viên (\`specialist\`, \`admin\`) quản lý nội dung sư phạm, duyệt chợ truyện.
- **[Admin]**: Dành riêng cho Quản trị viên cấp cao (\`admin\`) quản trị cấu hình hệ thống và xóa dữ liệu nhạy cảm.
    `,
    contact: {
      name: 'StoryWeaver AI Team (GFA26SE186)',
    },
  },
  servers: [
    {
      url: `http://localhost:${env.port}/api/v1`,
      description: 'Local Development Server',
    },
  ],
  tags: [
    { name: 'Health', description: 'Kiểm tra trạng thái hoạt động của hệ thống' },
    { name: 'Checkpoint Review', description: 'Specialist soát mẫu điểm dừng chấm điểm (ẩn tên thật)' },
    { name: 'Pedagogy', description: 'Tham số sư phạm do Specialist đặt (báo cáo EQ theo mức độ)' },
    { name: 'Auth', description: 'Đăng ký, Đăng nhập, Quản lý Token và Thông tin cá nhân' },
    { name: 'Publishing', description: 'Người bán và đăng bán truyện (bản sao gỡ cá nhân hoá)' },
    { name: 'Market', description: 'Chợ truyện: xem, mua (payOS), truyện đã mua' },
    { name: 'Admin Withdrawals', description: 'Rút tiền người bán: Admin chuyển khoản tay rồi đánh dấu đã chuyển / từ chối' },
    { name: 'Payments', description: 'Mua gói qua payOS: tạo link, trạng thái đơn, webhook' },
    { name: 'Kid Mode', description: 'Quản lý mã PIN và phiên đọc Chế độ Trẻ em' },
    { name: 'Email Verification', description: 'Gửi và xác thực địa chỉ email qua Brevo' },
    { name: 'Children', description: 'Quản lý hồ sơ bé và kiểm soát thời gian sử dụng màn hình' },
    { name: 'Characters', description: 'Quản lý nhân vật gia đình đưa vào truyện và chân dung AI' },
    { name: 'EQ Skills', description: 'Danh mục 5 nhóm năng lực trí tuệ cảm xúc chuẩn CASEL' },
    { name: 'Sub-skills', description: 'Kỹ năng con do Specialist soạn, mỗi kỹ năng trỏ về một mục CASEL cùng năng lực' },
    { name: 'Question Templates', description: 'Mẫu câu hỏi có phiên bản do Specialist soạn: nháp, ban hành, bản ban hành bất biến' },
    { name: 'Stories', description: 'Tạo truyện từ chủ đề và nhân vật, nhờ AI viết chữ, chỉnh sửa trang và điểm dừng cảm xúc, phụ huynh xem xét trước khi cho bé đọc' },
    { name: 'Content Library', description: 'Thư viện tài nguyên: âm thanh UI và thống kê thư viện' },
    { name: 'Bookshelf', description: 'Quản lý tủ sách cá nhân của bé và theo dõi tiến độ đọc truyện' },
    { name: 'Payments', description: 'Mua gói qua payOS: tạo link, trạng thái đơn, webhook' },
    { name: 'Kid Mode', description: 'Bé đọc truyện trong tủ sách, trả lời điểm dừng, BE chấm EQ (token kid_session)' },
    { name: 'Marketplace', description: 'Chợ truyện cộng đồng: hồ sơ tác giả, đăng bán, nhận miễn phí và đánh giá sản phẩm' },
    { name: 'Moderation', description: 'Kiểm duyệt an toàn nội dung, từ khóa cấm, duyệt tác phẩm và báo cáo vi phạm' },
    { name: 'Plans & Subscriptions', description: 'Gói thành viên, định mức tạo truyện/chân dung AI và quyền lợi tài khoản' },
    { name: 'Wallets & Financials', description: 'Ví xu phụ huynh, số dư thu nhập tác giả (Seller Wallet), sổ cái giao dịch và yêu cầu rút tiền' },
    { name: 'Reports & Supervision', description: 'Báo cáo EQ biểu đồ radar, tiến trình học tập và giám sát nền tảng' },
    { name: 'Platform & Audit Logs', description: 'Cài đặt tham số hệ thống và nhật ký kiểm toán quản trị' },
    { name: 'Cart', description: 'Giỏ hàng mua sắm truyện chợ cộng đồng' },
    { name: 'Orders', description: 'Đơn hàng mua gói Subscription, nạp Credit hoặc mua truyện' },
    { name: 'Entitlements', description: 'Quyền sở hữu truyện chợ đã mua & cá nhân hóa vào tủ sách' },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Nhập access token nhận được từ API đăng nhập hoặc đăng ký (không cần gõ từ khóa "Bearer").',
      },
    },
    schemas: {
      StoryCover: {
        type: 'object',
        description:
          'Ảnh bìa truyện = ảnh một cảnh (1024x1024, không chữ). `imageUrl`: cảnh phụ huynh chọn (`PUT /stories/{id}/cover`) nếu đã có ảnh, ' +
          'không thì cảnh 1, không thì `null` → Web vẽ bìa dự phòng theo màu năng lực `competency`. Listing: ưu tiên `listings.cover_image_key`.',
        properties: {
          imageUrl: { type: 'string', nullable: true, description: 'Link Cloudinary có chữ ký' },
          competency: {
            type: 'string',
            nullable: true,
            enum: ['self_awareness', 'self_management', 'social_awareness', 'relationship_skills', 'responsible_decision_making', null],
            description: 'casel_code của kỹ năng chính: chủ đề → năng lực của chủ đề; family → kỹ năng con vị trí 1; tự viết không chủ đề → null',
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', example: 'd3b07384-d113-49d6-a246-24b5d2757279' },
          role: { type: 'string', enum: ['parent', 'specialist', 'admin'], example: 'parent' },
          username: { type: 'string', example: 'hoangnam' },
          email: { type: 'string', format: 'email', example: 'hoangnam@example.com' },
          fullName: { type: 'string', example: 'Nguyễn Hoàng Nam' },
          phone: { type: 'string', nullable: true, example: '0901234567' },
          hasKidPin: { type: 'boolean', example: false, description: 'Phụ huynh đã thiết lập mã PIN thoát chưa' },
          emailVerifiedAt: { type: 'string', format: 'date-time', nullable: true, example: null },
          createdAt: { type: 'string', format: 'date-time', example: '2026-09-24T10:00:00.000Z' },
        },
      },
      Tokens: {
        type: 'object',
        properties: {
          accessToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
          refreshToken: { type: 'string', example: '4a7b9c1d2e3f4a5b6c7d8e9f0a1b2c3d...' },
          expiresIn: { type: 'string', example: '15m' },
        },
      },
      SuccessResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Operation completed successfully' },
          data: { type: 'object' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validation failed' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string', example: 'body.email' },
                message: { type: 'string', example: 'Invalid email address' },
              },
            },
          },
        },
      },
      Child: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', example: '76693be8-831c-41a7-bdaa-6e07fc5c6457' },
          name: { type: 'string', example: 'Bé Bo' },
          birthDate: { type: 'string', format: 'date', nullable: true, example: '2019-05-10' },
          age: { type: 'integer', nullable: true, example: 7 },
          dailyScreenTimeMinutes: { type: 'integer', example: 30 },
          preferredVoice: { type: 'string', enum: ['northern_female', 'northern_male', 'central_female', 'central_male', 'southern_female', 'southern_male'], nullable: true, example: 'northern_female', description: 'Giọng gợi ý khi tạo truyện cho bé' },
          character: {
            type: 'object',
            nullable: true,
            description: 'Nhân vật đại diện của bé (characters.child_id); null nếu chưa có',
            properties: {
              id: { type: 'string', format: 'uuid' },
              name: { type: 'string', example: 'Bé Bo' },
              appearance: { type: 'string', example: 'Bé trai tóc ngắn xoăn, hay mặc áo khủng long xanh' },
              portraitImageKey: { type: 'string', nullable: true },
              portraitStatus: { type: 'string', enum: ['none', 'queued', 'generating', 'ready', 'failed'] },
            },
          },
          booksCount: { type: 'integer', example: 8 },
          completedSessionsCount: { type: 'integer', example: 6, description: 'Số truyện KHÁC NHAU bé đã đọc xong ít nhất một lần (đọc lại không tính thêm), bỏ truyện đã được hoàn tiền. Tên trường giữ nguyên cho tương thích.' },
          createdAt: { type: 'string', format: 'date-time', example: '2026-09-24T10:00:00.000Z' },
          updatedAt: { type: 'string', format: 'date-time', example: '2026-09-24T10:00:00.000Z' },
        },
      },
      Character: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', example: 'e3b07384-d113-49d6-a246-24b5d2757279' },
          parentId: { type: 'string', format: 'uuid', example: 'd3b07384-d113-49d6-a246-24b5d2757279' },
          childId: { type: 'string', format: 'uuid', nullable: true, example: '76693be8-831c-41a7-bdaa-6e07fc5c6457' },
          name: { type: 'string', example: 'Bé Miu' },
          role: { type: 'string', enum: ['self', 'sibling', 'parent', 'relative', 'pet', 'toy'], example: 'self' },
          appearance: { type: 'string', example: 'Bé gái 5 tuổi tóc búi hai bên, đeo nơ hồng, mắt to tròn tinh nghịch' },
          portraitImageKey: { type: 'string', nullable: true, example: 'characters/portraits/3f2a-1.png' },
          genPrompt: { type: 'string', nullable: true, example: 'Portrait of Bé Miu...' },
          genSeed: { type: 'string', nullable: true, example: '123456789' },
          portraitStatus: { type: 'string', enum: ['none', 'queued', 'generating', 'ready', 'failed'], example: 'none' },
          createdAt: { type: 'string', format: 'date-time', example: '2026-09-24T10:00:00.000Z' },
          updatedAt: { type: 'string', format: 'date-time', example: '2026-09-24T10:00:00.000Z' },
          child: {
            type: 'object',
            nullable: true,
            properties: {
              id: { type: 'string', format: 'uuid' },
              name: { type: 'string' },
              birthDate: { type: 'string', format: 'date' },
            },
          },
        },
      },
      ChildUsage: {
        type: 'object',
        properties: {
          childId: { type: 'string', format: 'uuid', example: '76693be8-831c-41a7-bdaa-6e07fc5c6457' },
          date: { type: 'string', format: 'date', example: '2026-09-24', description: 'Ngày theo giờ Việt Nam' },
          dailyLimitMinutes: { type: 'integer', example: 30 },
          usedMinutes: { type: 'integer', example: 15 },
          usedSeconds: { type: 'integer', example: 900 },
          remainingMinutes: { type: 'integer', example: 15 },
          isLimitReached: { type: 'boolean', example: false },
          sessionsCount: { type: 'integer', example: 1 },
        },
      },
      EqSkill: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', example: '841c1656-9de0-404d-ac91-4202335bf08f' },
          caselCode: {
            type: 'string',
            enum: ['self_awareness', 'self_management', 'social_awareness', 'relationship_skills', 'responsible_decision_making'],
            example: 'self_awareness',
          },
          nameVi: { type: 'string', example: 'Tự nhận thức' },
          nameEn: { type: 'string', example: 'Self-Awareness' },
          description: { type: 'string', example: 'Khả năng hiểu rõ cảm xúc, suy nghĩ và giá trị của bản thân...' },
          displayOrder: { type: 'integer', example: 1 },
          activeTemplatesCount: { type: 'integer', example: 3 },
        },
      },
      TemplateSlot: {
        type: 'object',
        properties: {
          slotKey: { type: 'string', example: '{CON}' },
          characterRole: { type: 'string', enum: ['self', 'sibling', 'parent', 'relative', 'pet', 'toy'], example: 'self' },
          defaultName: { type: 'string', example: 'Bé' },
        },
      },
      TemplateChoiceSignal: {
        type: 'object',
        properties: {
          skillId: { type: 'string', format: 'uuid' },
          delta: { type: 'integer', example: 2 },
          skill: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              caselCode: { type: 'string', example: 'relationship_skills' },
              nameVi: { type: 'string', example: 'Kỹ năng quan hệ' },
            },
          },
        },
      },
      TemplateChoiceType: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          choiceOrder: { type: 'integer', example: 1 },
          typeCode: { type: 'string', example: 'CHIA_SE_DOI_LUOT' },
          description: { type: 'string', example: 'Nhường bạn chơi trước 5 phút rồi đổi lượt cho nhau' },
          isProsocial: { type: 'boolean', example: true },
          choiceSignals: {
            type: 'array',
            items: { $ref: '#/components/schemas/TemplateChoiceSignal' },
          },
        },
      },
      TemplateStage: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          stageOrder: { type: 'integer', example: 1 },
          learningObjective: { type: 'string', example: 'Nhận diện niềm vui khi có món đồ chơi mới...' },
          emotionToName: { type: 'string', nullable: true, example: 'bực bội' },
          leadInPages: { type: 'integer', example: 2 },
          isClimax: { type: 'boolean', example: true },
          choiceTypes: {
            type: 'array',
            items: { $ref: '#/components/schemas/TemplateChoiceType' },
          },
        },
      },
      Template: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', example: '3c7766ca-55cf-4c9d-aef1-5aaf1ee79772' },
          title: { type: 'string', example: 'Tập chia sẻ đồ chơi cùng bạn' },
          description: { type: 'string', example: 'Giúp bé nhận diện niềm vui khi chơi chung...' },
          primarySkill: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              caselCode: { type: 'string', example: 'relationship_skills' },
              nameVi: { type: 'string', example: 'Kỹ năng quan hệ' },
            },
          },
          ageMin: { type: 'integer', example: 4 },
          ageMax: { type: 'integer', example: 7 },
          status: { type: 'string', enum: ['draft', 'active', 'retired'], example: 'active' },
          slots: {
            type: 'array',
            items: { $ref: '#/components/schemas/TemplateSlot' },
          },
          stagesCount: { type: 'integer', example: 3 },
          storiesCount: { type: 'integer', example: 0 },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: '[Public] Kiểm tra trạng thái server',
        description: '**Quyền truy cập:** `Public` (Không yêu cầu đăng nhập).\nKiểm tra trạng thái hoạt động của server và database connectivity.',
        security: [],
        responses: {
          200: {
            description: 'Server hoạt động bình thường',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    timestamp: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
          },
        },
      },
    },

    // ---- AUTH ----
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: '[Public] Đăng ký tài khoản phụ huynh mới',
        description: '**Quyền truy cập:** `Public` (Không yêu cầu đăng nhập).\nTạo tài khoản mới, khởi tạo ví tiền và tự động gửi email xác thực qua Brevo.',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'email', 'password'],
                properties: {
                  username: { type: 'string', example: 'hoangnam', minLength: 3, maxLength: 50 },
                  email: { type: 'string', format: 'email', example: 'hoangnam@example.com' },
                  password: { type: 'string', minLength: 8, example: 'mypassword123' },
                  fullName: { type: 'string', example: 'Nguyễn Hoàng Nam' },
                  phone: { type: 'string', example: '0901234567' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Đăng ký thành công, trả về user và tokens',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            user: { $ref: '#/components/schemas/User' },
                            tokens: { $ref: '#/components/schemas/Tokens' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          400: { description: 'Dữ liệu không hợp lệ', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Email hoặc Username đã tồn tại', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },

    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: '[Public] Đăng nhập vào hệ thống',
        description: '**Quyền truy cập:** `Public` (Không yêu cầu đăng nhập).\nCho phép đăng nhập bằng email hoặc username kèm theo mật khẩu.',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                properties: {
                  emailOrUsername: { type: 'string', example: 'hoangnam', description: 'Có thể điền email hoặc username' },
                  email: { type: 'string', format: 'email', example: 'hoangnam@example.com' },
                  username: { type: 'string', example: 'hoangnam' },
                  password: { type: 'string', example: 'mypassword123' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Đăng nhập thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            user: { $ref: '#/components/schemas/User' },
                            tokens: { $ref: '#/components/schemas/Tokens' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { description: 'Sai tài khoản hoặc mật khẩu', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },

    '/auth/refresh-tokens': {
      post: {
        tags: ['Auth'],
        summary: '[Public] Làm mới token (Token Rotation)',
        description: '**Quyền truy cập:** `Public` (Cần refreshToken trong body).\nGửi refresh token cũ để nhận về cặp access token và refresh token mới.',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: {
                  refreshToken: { type: 'string', example: '4a7b9c1d2e3f4a5b6c7d8e9f0a1b2c3d...' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Làm mới token thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            tokens: { $ref: '#/components/schemas/Tokens' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { description: 'Token không hợp lệ hoặc đã bị xoay vòng', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },

    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: '[Public] Đăng xuất khỏi hệ thống',
        description: '**Quyền truy cập:** `Public` (Cần refreshToken trong body).\nVô hiệu hóa và thu hồi refresh token hiện tại.',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: {
                  refreshToken: { type: 'string', example: '4a7b9c1d2e3f4a5b6c7d8e9f0a1b2c3d...' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Đăng xuất thành công', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
        },
      },
    },

    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: '[Parent | Specialist | Admin] Lấy thông tin tài khoản hiện tại',
        description: '**Quyền truy cập:** Đã đăng nhập (`parent`, `specialist`, `admin`).\nLấy thông tin tài khoản đang đăng nhập kèm số dư ví credit/earning.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: {
            description: 'Thông tin tài khoản và số dư ví',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            user: {
                              allOf: [
                                { $ref: '#/components/schemas/User' },
                                {
                                  properties: {
                                    wallet: {
                                      type: 'object',
                                      properties: {
                                        creditBalance: { type: 'integer', example: 0 },
                                        earningAvailableVnd: { type: 'string', example: '0' },
                                      },
                                    },
                                  },
                                },
                              ],
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { description: 'Chưa đăng nhập hoặc token hết hạn', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },

    // ---- KID MODE ----
    '/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Quên mật khẩu — gửi mã khôi phục qua email',
        description: 'Mã hiệu lực 1 giờ, dùng một lần; mã cũ chưa dùng hết hiệu lực. Email chưa đăng ký → 404 (từ 2026-12-23, trước đó luôn 200).',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } } } } },
        responses: { 200: { description: 'Đã gửi mã' }, 404: { description: 'Email chưa được đăng ký' }, 403: { description: 'Tài khoản đang bị khoá' }, 502: { description: 'Không gửi được email' } },
      },
    },
    '/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Đặt lại mật khẩu bằng mã trong email',
        description: 'Thành công → thu hồi mọi phiên đăng nhập (refresh token) cũ.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['token', 'newPassword'], properties: { token: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } } } } } },
        responses: { 200: { description: 'Đã đặt lại' }, 400: { description: 'Mã sai / đã dùng / hết hạn' } },
      },
    },
    '/auth/change-password': {
      put: {
        tags: ['Auth'],
        summary: 'Đổi mật khẩu (đang đăng nhập)',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } } } } } },
        responses: { 200: { description: 'Đã đổi' }, 400: { description: 'Mật khẩu hiện tại sai / mật khẩu mới trùng mật khẩu cũ' } },
      },
    },

    '/auth/kid-pin/set': {
      post: {
        tags: ['Kid Mode'],
        summary: '[Parent] Thiết lập mã PIN thoát Kid Mode lần đầu',
        description: '**Quyền truy cập:** `parent` | `admin`.\nThiết lập mã PIN (4-6 chữ số) lần đầu dùng để khóa và thoát khỏi Chế độ Trẻ em.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['pin'],
                properties: {
                  pin: { type: 'string', example: '1234', pattern: '^\\d{4,6}$', description: 'Mã PIN gồm 4 đến 6 chữ số' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cài đặt mã PIN thành công' },
          400: { description: 'Mã PIN đã được đặt trước đó (hãy dùng endpoint đổi PIN)' },
          401: { description: 'Chưa đăng nhập' },
        },
      },
    },

    '/auth/kid-pin/change': {
      put: {
        tags: ['Kid Mode'],
        summary: '[Parent] Thay đổi mã PIN thoát Kid Mode',
        description: '**Quyền truy cập:** `parent` | `admin`.\nThay đổi mã PIN thoát Kid Mode (yêu cầu mã PIN hiện tại hoặc mật khẩu phụ huynh).',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['newPin'],
                properties: {
                  currentPin: { type: 'string', example: '1234', description: 'Mã PIN hiện tại' },
                  password: { type: 'string', example: 'mypassword123', description: 'Hoặc nhập mật khẩu tài khoản nếu quên PIN' },
                  newPin: { type: 'string', example: '9876', pattern: '^\\d{4,6}$', description: 'Mã PIN mới gồm 4 đến 6 chữ số' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Đổi mã PIN thành công' },
          400: { description: 'Mã PIN cũ hoặc mật khẩu không chính xác' },
        },
      },
    },

    '/auth/kid-mode/enter': {
      post: {
        tags: ['Kid Mode'],
        summary: '[Parent] Chuyển sang Chế độ Trẻ em (Kid Mode)',
        description: '**Quyền truy cập:** `parent` | `admin`.\nKích hoạt Chế độ Trẻ em cho một bé cụ thể, sinh ra token phiên làm việc `kid_session` giới hạn quyền.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['childId'],
                properties: {
                  childId: { type: 'string', format: 'uuid', example: '76693be8-831c-41a7-bdaa-6e07fc5c6457' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Vào Kid Mode thành công, trả về token phiên',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            child: { type: 'object' },
                            session: {
                              type: 'object',
                              properties: {
                                kidSessionToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIs...' },
                                expiresIn: { type: 'string', example: '24h' },
                              },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          403: { description: 'Chưa cài đặt mã PIN bảo vệ' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/auth/kid-mode/exit': {
      post: {
        tags: ['Kid Mode'],
        summary: '[Kid Session | Parent] Thoát Chế độ Trẻ em về Chế độ Phụ huynh',
        description: '**Quyền truy cập:** Phiên đọc bé (`kid_session`) hoặc Phụ huynh.\nThoát khỏi Chế độ Trẻ em về Chế độ Phụ huynh bằng cách xác thực mã PIN thoát (4-6 chữ số).',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['pin'],
                properties: {
                  pin: { type: 'string', example: '9876', description: 'Mã PIN bảo vệ của phụ huynh' },
                  kidSessionToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIs...', description: 'Token phiên của bé (nếu không truyền qua Header)' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Thoát thành công, trả về bộ access token phụ huynh mới',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            tokens: { $ref: '#/components/schemas/Tokens' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { description: 'Sai mã PIN hoặc phiên của bé không hợp lệ' },
        },
      },
    },

    // ---- EMAIL VERIFICATION ----
    '/auth/send-verification-email': {
      post: {
        tags: ['Email Verification'],
        summary: '[Auth] Gửi lại mã xác thực email',
        description: '**Quyền truy cập:** Đã đăng nhập (tài khoản chưa xác thực vẫn gọi được).\nGửi mã xác thực mới (hiệu lực 24 giờ) tới email của chính tài khoản đang đăng nhập; mã cũ chưa dùng bị vô hiệu. Không có body.\nPhải cách mã gần nhất (kể cả mã gửi lúc đăng ký) ít nhất 60 giây, sớm hơn trả 429 kèm `errors[0].retryAfterSeconds`.\nThành công: `data.retryAfterSeconds` = số giây phải chờ trước lần gửi tiếp.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Đã gửi mã xác thực. data: { retryAfterSeconds: 60 }' },
          400: { description: 'Email đã được xác thực trước đó' },
          401: { description: 'Chưa đăng nhập' },
          429: { description: 'Gửi lại quá sớm. errors: [{ path: "retryAfterSeconds", message, retryAfterSeconds }]' },
        },
      },
    },

    '/auth/verify-email': {
      post: {
        tags: ['Email Verification'],
        summary: '[Auth] Xác thực Email bằng mã trong email',
        description: '**Quyền truy cập:** Đã đăng nhập (tài khoản chưa xác thực vẫn gọi được).\nEmail xác thực chỉ chứa mã (token, hiệu lực 24 giờ). Người dùng dán mã vào trang Xác thực email, Web gửi lên qua JSON body. Mã chỉ xác thực đúng tài khoản đang đăng nhập: mã của tài khoản khác trả 400.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token'],
                properties: {
                  token: { type: 'string', example: 'a1b2c3d4e5f67890123456789abcdef0' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Xác thực email thành công' },
          400: { description: 'Mã không hợp lệ, đã dùng, hết hạn hoặc thuộc tài khoản khác' },
          401: { description: 'Chưa đăng nhập' },
        },
      },
    },

    // ---- CHILDREN PROFILES ----
    '/children': {
      get: {
        tags: ['Children'],
        summary: '[Parent] Lấy danh sách hồ sơ các bé của phụ huynh',
        description: '**Quyền truy cập:** `parent` | `admin`.\nLấy danh sách toàn bộ hồ sơ các bé thuộc tài khoản phụ huynh hiện tại.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: {
            description: 'Danh sách hồ sơ bé',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            children: {
                              type: 'array',
                              items: { $ref: '#/components/schemas/Child' },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: { description: 'Chưa đăng nhập' },
        },
      },
      post: {
        tags: ['Children'],
        summary: '[Parent] Tạo hồ sơ bé mới',
        description: '**Quyền truy cập:** `parent` | `admin`.\nTạo hồ sơ bé mới (tự động kiểm tra hạn ngạch gói cước, miễn phí tối đa 2 bé).',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string', example: 'Bé Bo', description: 'Tên hoặc biệt danh của bé' },
                  birthDate: { type: 'string', format: 'date', example: '2019-05-10', description: 'Ngày sinh (YYYY-MM-DD). Bé phải từ 5 đến 12 tuổi tính theo hôm nay (giờ VN); ngày sau hôm nay / không có thật / ngoài độ tuổi → 400.' },
                  dailyScreenTimeMinutes: { type: 'integer', example: 30, description: 'Thời gian màn hình tối đa trong ngày (phút)' },
                  preferredVoice: { type: 'string', enum: ['northern_female', 'northern_male', 'central_female', 'central_male', 'southern_female', 'southern_male'], example: 'northern_female', description: 'Giọng gợi ý khi tạo truyện cho bé (truyện có bé là nhân vật chính)' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Tạo hồ sơ bé thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            child: { $ref: '#/components/schemas/Child' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          400: { description: 'Dữ liệu không hợp lệ' },
          403: { description: 'Đã đạt giới hạn số lượng bé theo gói dịch vụ' },
        },
      },
    },

    '/children/{id}': {
      get: {
        tags: ['Children'],
        summary: '[Parent] Lấy chi tiết hồ sơ một bé',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu hồ sơ bé).\nXem chi tiết hồ sơ bé kèm cấu hình giờ đi ngủ và hạn mức màn hình.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
            example: '76693be8-831c-41a7-bdaa-6e07fc5c6457',
          },
        ],
        responses: {
          200: {
            description: 'Chi tiết hồ sơ bé',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            child: { $ref: '#/components/schemas/Child' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
      put: {
        tags: ['Children'],
        summary: '[Parent] Cập nhật hồ sơ bé',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu hồ sơ bé).\nCập nhật thông tin bé, giờ đi ngủ, giọng đọc ưa thích hoặc giới hạn màn hình.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
            example: '76693be8-831c-41a7-bdaa-6e07fc5c6457',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'Bé Bo Đẹp Trai' },
                  birthDate: { type: 'string', format: 'date', example: '2019-05-10', description: 'Bé phải từ 5 đến 12 tuổi (giờ VN); ngoài khoảng → 400.' },
                  dailyScreenTimeMinutes: { type: 'integer', example: 45 },
                  preferredVoice: { type: 'string', enum: ['northern_female', 'northern_male', 'central_female', 'central_male', 'southern_female', 'southern_male'], nullable: true, example: 'southern_female' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Cập nhật thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            child: { $ref: '#/components/schemas/Child' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
      delete: {
        tags: ['Children'],
        summary: '[Parent] Xóa hồ sơ bé (Soft delete)',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu hồ sơ bé).\nXóa mềm hồ sơ bé và tự động thu hồi mọi phiên đọc truyện đang hoạt động.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
            example: '76693be8-831c-41a7-bdaa-6e07fc5c6457',
          },
        ],
        responses: {
          200: { description: 'Xóa hồ sơ bé thành công' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/children/{id}/usage': {
      get: {
        tags: ['Children'],
        summary: '[Kid Session | Parent] Xem thống kê thời lượng sử dụng màn hình của bé',
        description: '**Quyền truy cập:** `parent` hoặc phiên `kid_session`.\nXem thống kê thời lượng sử dụng màn hình trong ngày của bé, số phút còn lại và cảnh báo giờ đi ngủ.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
          },
          {
            name: 'date',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'date', example: '2026-09-24' },
            description: 'Ngày cần tra cứu (YYYY-MM-DD), mặc định là ngày hôm nay',
          },
        ],
        responses: {
          200: {
            description: 'Thống kê thời lượng sử dụng',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: { $ref: '#/components/schemas/ChildUsage' },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
      post: {
        tags: ['Children'],
        summary: '[Kid Session | Parent] Ghi nhận thời lượng phiên sử dụng',
        description: '**Quyền truy cập:** `parent` hoặc phiên `kid_session`.\nGhi nhận thêm số phút đọc truyện của bé vào hệ thống kiểm soát thời gian sử dụng.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['startedAt', 'endedAt'],
                description: 'duration_seconds và usage_date (giờ Việt Nam) do DB tự tính',
                properties: {
                  startedAt: { type: 'string', format: 'date-time', description: 'Thời điểm bắt đầu phiên' },
                  endedAt: { type: 'string', format: 'date-time', description: 'Thời điểm kết thúc phiên (sau startedAt)' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Ghi nhận phiên sử dụng thành công' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/children/{id}/overview': {
      get: {
        tags: ['Children'],
        summary: '[Parent] Xem tổng quan bảng điều khiển của bé (Dashboard Overview)',
        description: 'Tổng hợp toàn diện thông tin bé: hồ sơ, tuổi tính theo ngày sinh, nhân vật đại diện (self character), thời lượng màn hình hôm nay, trạng thái giờ đi ngủ, thống kê tủ sách, truyện đang đọc dở và `eqReport` = nội dung của `/children/{id}/eq-report` (mức độ 5 năng lực + kỹ năng con + topic gợi ý; không còn điểm 0–100).',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'ID hồ sơ bé' },
        ],
        responses: {
          200: { description: 'Tổng quan hồ sơ và tiến độ học tập của bé' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/children/{id}/avatar': {
      put: {
        tags: ['Children'],
        summary: '[Parent] Cập nhật chân dung / ngoại hình đại diện của bé',
        description: 'Cập nhật ảnh đại diện và mô tả ngoại hình nhân vật `self` của bé dùng làm ảnh tham chiếu khi vẽ truyện.',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'ID hồ sơ bé' },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  appearance: { type: 'string', example: 'Bé trai 6 tuổi, tóc cắt ngắn, mắt to tròn, mặc áo thun xanh' },
                  portraitImageKey: { type: 'string', example: 'characters/portraits/be-bo-avatar.webp' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cập nhật avatar thành công' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/children/{id}/bookshelf': {
      get: {
        tags: ['Children'],
        summary: '[Parent] Lấy danh sách truyện trong tủ sách của riêng bé',
        description: 'Truy vấn nhanh tủ sách của bé mà không cần truyền query childId qua `/bookshelf`.',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'ID hồ sơ bé' },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Danh sách truyện trong tủ sách' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
    },

    '/characters': {
      post: {
        tags: ['Characters'],
        summary: '[Parent] Tạo nhân vật gia đình mới',
        description: '**Quyền truy cập:** `parent` | `admin`.\nTạo nhân vật gia đình mới từ mô tả chữ an toàn, liên kết với bé (tối đa 5 nhân vật với gói miễn phí).',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'role', 'appearance'],
                properties: {
                  name: { type: 'string', example: 'Bé Miu', description: 'Tên nhân vật' },
                  role: {
                    type: 'string',
                    enum: ['self', 'sibling', 'parent', 'relative', 'pet', 'toy'],
                    example: 'self',
                    description: 'Vai trò trong truyện',
                  },
                  appearance: {
                    type: 'string',
                    example: 'Bé gái 5 tuổi, tóc ngắn ngang vai màu đen cài nơ đỏ, mắt to tròn hay cười, mặc váy hoa',
                    description: 'Mô tả ngoại hình thuần văn bản (không tải ảnh thật của trẻ)',
                  },
                  childId: { type: 'string', format: 'uuid', description: 'Liên kết tới hồ sơ bé (nếu role là self/sibling)' },
                  portraitImageKey: { type: 'string', description: 'URL hoặc key ảnh chân dung (nếu có sẵn)' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Tạo nhân vật thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            character: { $ref: '#/components/schemas/Character' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          400: { description: 'Dữ liệu không hợp lệ hoặc hồ sơ bé liên kết không đúng' },
          403: { description: 'Đã đạt giới hạn tối đa số nhân vật theo gói cước hiện tại' },
        },
      },
      get: {
        tags: ['Characters'],
        summary: '[Parent] Lấy danh sách nhân vật của phụ huynh',
        description: '**Quyền truy cập:** `parent` | `admin`.\nLấy danh sách nhân vật gia đình của phụ huynh (hỗ trợ lọc theo vai trò role hoặc theo bé childId).',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'role',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['self', 'sibling', 'parent', 'relative', 'pet', 'toy'] },
            description: 'Lọc theo vai trò nhân vật',
          },
          {
            name: 'childId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
            description: 'Lọc theo ID hồ sơ bé liên kết',
          },
        ],
        responses: {
          200: {
            description: 'Lấy danh sách nhân vật thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            characters: {
                              type: 'array',
                              items: { $ref: '#/components/schemas/Character' },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
    '/characters/{id}': {
      get: {
        tags: ['Characters'],
        summary: '[Parent] Lấy thông tin chi tiết một nhân vật',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu nhân vật).\nXem chi tiết nhân vật gia đình, mô tả ngoại hình và trạng thái ảnh đại diện AI.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID nhân vật',
          },
        ],
        responses: {
          200: {
            description: 'Lấy chi tiết nhân vật thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            character: { $ref: '#/components/schemas/Character' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy nhân vật' },
        },
      },
      put: {
        tags: ['Characters'],
        summary: '[Parent] Cập nhật thông tin nhân vật',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu nhân vật).\nCập nhật tên gọi, vai trò hoặc đặc điểm nhận dạng của nhân vật.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID nhân vật',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'Bé Miu Siêu Quậy' },
                  role: { type: 'string', enum: ['self', 'sibling', 'parent', 'relative', 'pet', 'toy'] },
                  appearance: { type: 'string', example: 'Tóc ngắn ngang vai cài nơ xanh, áo len sọc vàng' },
                  childId: { type: 'string', format: 'uuid', nullable: true },
                  portraitImageKey: { type: 'string', nullable: true },
                  portraitStatus: { type: 'string', enum: ['none', 'queued', 'generating', 'ready', 'failed'] },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cập nhật nhân vật thành công' },
          404: { description: 'Không tìm thấy nhân vật' },
        },
      },
      delete: {
        tags: ['Characters'],
        summary: '[Parent] Xóa mềm nhân vật',
        description: '**Quyền truy cập:** `parent` | `admin` (Chính chủ sở hữu nhân vật).\nXóa mềm nhân vật khỏi danh sách gia đình.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID nhân vật',
          },
        ],
        responses: {
          200: { description: 'Xóa nhân vật thành công' },
          404: { description: 'Không tìm thấy nhân vật' },
        },
      },
    },
    '/characters/{id}/portrait': {
      post: {
        tags: ['Characters'],
        summary: '[Parent] Vẽ chân dung AI cho nhân vật (1 ảnh, làm ảnh tham chiếu cho tranh)',
        description:
          '**Quyền truy cập:** chủ nhân vật.\nGiữ `ai_cost.character_portrait` credit, xếp job `character_portrait` (Cloudflare Workers AI), trả **202**; `portraitStatus` đi `queued` → `generating` → `ready` / `failed` (lỗi thì hoàn credit). Chỉ gửi mô tả ngoại hình đã bỏ mọi tên trong gia đình; phong cách vẽ cố định ở ai/. Không nhận body.\n\n' +
          'Lỗi: 404 không phải nhân vật của bạn · 409 đang vẽ · 402 không đủ credit · 422 chưa có mô tả ngoại hình · 503 hàng đợi lỗi (đã hoàn credit).',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID nhân vật',
          },
        ],
        responses: {
          200: {
            description: 'Đã đưa yêu cầu tạo chân dung vào hàng đợi',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            character: { $ref: '#/components/schemas/Character' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy nhân vật' },
        },
      },
    },
    '/eq-skills': {
      get: {
        tags: ['EQ Skills'],
        summary: '[Public] Lấy danh mục 5 nhóm năng lực trí tuệ cảm xúc chuẩn quốc tế CASEL',
        description: '**Quyền truy cập:** `Public` (Không yêu cầu đăng nhập).\nLấy danh mục 5 nhóm năng lực trí tuệ cảm xúc chuẩn quốc tế CASEL kèm số lượng kịch bản truyện mẫu liên quan.',
        security: [],
        parameters: [
          {
            name: 'search',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Tìm kiếm theo tên hoặc mô tả kỹ năng',
          },
        ],
        responses: {
          200: {
            description: 'Danh sách kỹ năng EQ thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            skills: {
                              type: 'array',
                              items: { $ref: '#/components/schemas/EqSkill' },
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
    '/eq-skills/{id}': {
      get: {
        tags: ['EQ Skills'],
        summary: '[Public] Xem chi tiết một kỹ năng EQ',
        description: '**Quyền truy cập:** `Public` (Không yêu cầu đăng nhập).\nXem chi tiết một nhóm kỹ năng EQ chuẩn CASEL (chấp nhận UUID hoặc mã CASEL như self_awareness, social_awareness...).',
        security: [],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'relationship_skills',
            description: 'UUID hoặc caselCode của kỹ năng',
          },
        ],
        responses: {
          200: {
            description: 'Lấy chi tiết kỹ năng EQ thành công',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/SuccessResponse' },
                    {
                      properties: {
                        data: {
                          properties: {
                            skill: { $ref: '#/components/schemas/EqSkill' },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          404: { description: 'Không tìm thấy kỹ năng EQ' },
        },
      },
    },

    // ---- BOOKSHELF ----
    '/bookshelf': {
      get: {
        tags: ['Bookshelf'],
        summary: '[Parent | Kid Session] Lấy danh sách truyện trong tủ sách của bé',
        description: '**Quyền truy cập:** `parent`, `admin`, hoặc phiên đọc `kid_session`.\nLấy toàn bộ truyện trong tủ sách của bé kèm tiến độ đọc mới nhất (phần trăm hoàn thành, trang đang đọc dở).\nTruyện mua từ Chợ có `market: { listingId, reported }` (reported = phụ huynh đã báo cáo); truyện riêng `market: null`.\nMỗi truyện có `entry` (topic | family | handwritten), `topic` { title, competency } | null, `primarySkill` { name, competency } | null (kỹ năng chính của truyện Kể chuyện nhà mình) và `competency` (năng lực CASEL: theo chuyện mẫu, hoặc theo kỹ năng chính; null với truyện tự viết). Lọc `competency` dùng trường này.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'childId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
          },
          {
            name: 'search',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Tìm kiếm theo tên truyện',
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 10 },
          },
        ],
        responses: {
          200: { description: 'Lấy danh sách tủ sách thành công' },
          400: { description: 'Dữ liệu không hợp lệ' },
          401: { description: 'Chưa đăng nhập' },
          404: { description: 'Không tìm thấy hồ sơ bé' },
        },
      },
      post: {
        tags: ['Bookshelf'],
        summary: '[Parent] Thêm truyện vào tủ sách của bé',
        description: '**Quyền truy cập:** `parent`, `admin`.\nThêm một câu chuyện vào tủ sách cá nhân của bé.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['childId', 'storyId'],
                properties: {
                  childId: { type: 'string', format: 'uuid' },
                  storyId: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Thêm truyện vào tủ sách thành công' },
          404: { description: 'Không tìm thấy hồ sơ bé hoặc truyện' },
        },
      },
    },

    '/bookshelf/check/{storyId}': {
      get: {
        tags: ['Bookshelf'],
        summary: '[Parent | Kid Session] Kiểm tra truyện đã có trong tủ sách của bé chưa',
        description: '**Quyền truy cập:** `parent`, `admin`, hoặc phiên đọc `kid_session`.\nKiểm tra xem truyện đã được thêm vào tủ sách của bé hay chưa.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'storyId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID câu chuyện',
          },
          {
            name: 'childId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
          },
        ],
        responses: {
          200: { description: 'Kiểm tra trạng thái tủ sách thành công' },
        },
      },
    },

    '/bookshelf/{storyId}': {
      delete: {
        tags: ['Bookshelf'],
        summary: '[Parent] Xóa truyện khỏi tủ sách của bé',
        description: '**Quyền truy cập:** `parent`, `admin`.\nXóa một câu chuyện khỏi tủ sách của bé (không làm mất lịch sử đọc truyện đã ghi nhận).',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'storyId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID câu chuyện',
          },
          {
            name: 'childId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'ID hồ sơ bé',
          },
        ],
        responses: {
          200: { description: 'Xóa truyện khỏi tủ sách thành công' },
          404: { description: 'Truyện không có trong tủ sách' },
        },
      },
    },

    // ---- PUBLISHING + MODERATION (rev8 luong 3) ----
    '/sellers/me': { get: { tags: ['Publishing'], summary: '[Parent] Hồ sơ người bán của tôi', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ seller | null, planCanSell (= tài khoản Gia đình: đã mua gói credit có phí) }' } } }, put: { tags: ['Publishing'], summary: '[Seller] Sửa hồ sơ bán (biệt danh, giới thiệu, kinh nghiệm)', description: 'Khi hồ sơ đang chờ duyệt hoặc đã duyệt; bị từ chối thì nộp lại qua /sellers/apply.', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { displayName: { type: 'string' }, bio: { type: 'string' }, expertise: { type: 'string' } } } } } }, responses: { 200: { description: '{ seller }' } } } },
    '/sellers/apply': { post: { tags: ['Publishing'], summary: '[Parent] Nộp hồ sơ người bán', description: 'Cần tài khoản Gia đình (đã mua ít nhất một gói credit có phí), không thì 422. Bị từ chối thì nộp lại được.', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['displayName'], properties: { displayName: { type: 'string' }, bio: { type: 'string' }, expertise: { type: 'string' } } } } } }, responses: { 200: { description: '{ seller }' }, 403: { description: 'Chưa xác thực email' } } } },
    '/listings/mine': { get: { tags: ['Publishing'], summary: '[Parent] Truyện tôi đăng bán', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ listings: [{ id, title, status, priceVnd (0 = miễn phí), cover: StoryCover, sourceStoryId, sourceStoryTitle (null khi truyện gốc đã xoá), previousListingId, versionNo (1 = bản gốc), purchaseCount, ratingAvg, ratingCount, lastDecision: { decision, comment, decidedAt, pageComments: [{ pageId, pageOrder, comment }] } | null }] }\n\n`lastDecision`: lượt duyệt đã quyết gần nhất. `pageComments`: nhận xét theo từng trang Specialist ghi trong lượt đó (chỉ trang có nhận xét), xếp theo số trang.' } } } },
    '/listings/{listingId}/versions': { post: { tags: ['Publishing'], summary: '[Seller] Gửi bản nháp thành phiên bản mới của truyện đang bán', description: 'Mỗi phiên bản là một sản phẩm riêng (2026-12-23): duyệt xong bản mới BÁN SONG SONG với bản cũ; người đã mua bản cũ giữ bản cũ, muốn bản mới thì mua riêng. Nội dung lấy từ bản nháp (POST /listings/{listingId}/draft), không lấy từ truyện của nhà. Chỉ cập nhật từ bản mới nhất: listing không published → 409; đã có bản mới hơn đang bán / tạm gỡ / chờ duyệt → 409. 422 khi: chưa có bản nháp, bản nháp chưa Hoàn tất / còn chỗ trống, nội dung giống hệt bản đang bán, title khác tên bản trước (errors[].path = listing.title), tên nhân vật trùng / có từ khoá chặn. Giọng đọc dùng lại audio của bản đang bán ở đoạn chữ không đổi.', security: [{ BearerAuth: [] }], parameters: [{ name: 'listingId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['priceVnd'], properties: { title: { type: 'string', description: 'Tuỳ chọn; phải trùng tên bản trước' }, description: { type: 'string' }, priceVnd: { type: 'integer' }, aliases: { type: 'array', items: { type: 'object', properties: { token: { type: 'string', example: '{NV1}' }, aliasName: { type: 'string' } } } } } } } } }, responses: { 201: { description: '{ listing } (previousListingId = listing đang bán, versionNo)' }, 403: { description: 'Chưa xác thực email' } } } },
    '/listings/{listingId}/draft': {
      get: { tags: ['Publishing'], summary: '[Seller] Trạng thái cập nhật phiên bản: bản đang bán, bản nháp, so sánh', description: 'Bản nháp = truyện kind=published chưa gắn listing, sửa bằng các API editor /stories/{id}/... như truyện thường (không đổi nhân vật, không vẽ tranh). Truyện của nhà và bản đang bán không bị đụng tới. 409 khi listing không phải bản mới nhất đang bán.', security: [{ BearerAuth: [] }], parameters: [{ name: 'listingId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ live: { id, title, description, priceVnd, versionNo, purchaseCount, publishedStoryId }, nextVersionNo, returnedVersion: { listingId, status, comment, priceVnd, description } | null (bản vừa bị yêu cầu sửa / từ chối; giá + mô tả lần gửi đó để điền sẵn), draft: StoryDetail | null, diff: { pages: [{ status: unchanged|edited|added|removed, pageId, pageOrder, previousPageId, previousPageOrder, previousText, checkpointChanged }], summary: { edited, added, removed, unchanged, changed } } | null }' } } },
      post: { tags: ['Publishing'], summary: '[Seller] Tạo bản nháp phiên bản mới', description: 'Chép nội dung bản đang bán (hoặc bản vừa bị yêu cầu sửa / từ chối nếu gửi fromListingId) thành bản nháp. Đã có bản nháp → trả lại bản đó. Bản nháp reviewedAt = null: sửa xong phải Hoàn tất.', security: [{ BearerAuth: [] }], parameters: [{ name: 'listingId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { fromListingId: { type: 'string', format: 'uuid' } } } } } }, responses: { 201: { description: 'Như GET' }, 422: { description: 'fromListingId không phải bản bị trả về của truyện này' } } },
      delete: { tags: ['Publishing'], summary: '[Seller] Bỏ bản nháp phiên bản mới', security: [{ BearerAuth: [] }], parameters: [{ name: 'listingId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: 'Như GET (draft = null)' }, 404: { description: 'Chưa có bản nháp' } } },
    },
    '/listings': { post: { tags: ['Publishing'], summary: '[Seller] Đăng bán một truyện riêng đã hoàn tất', description: 'Tạo bản sao published: bỏ situation / moment_summary / seed_event; giọng đọc dùng lại audio của truyện gốc cho đoạn có chữ (đã thay tên) giống hệt, chỉ đoạn khác (đổi tên nhân vật) mới đọc lại theo tên trong bản đăng bán. Đổi tên nhân vật là tuỳ chọn (aliases): token không gửi hoặc aliasName rỗng → giữ tên nhân vật gốc (không chặn tên thật). 422 khi hai nhân vật trùng tên, token không có trong truyện, hoặc tên truyện / mô tả / tên nhân vật có từ khoá chặn (errors[].path = listing.title | listing.description | aliases.{NVx}). Truyện gốc đã có bản đang bán / tạm gỡ / chờ duyệt → 409 (dùng POST /listings/{listingId}/versions).', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['storyId', 'title', 'priceVnd'], properties: { storyId: { type: 'string', format: 'uuid' }, title: { type: 'string' }, description: { type: 'string' }, priceVnd: { type: 'integer', example: 29000, description: 'Giá người bán tự đặt (VND): 0 = miễn phí (đơn 0đ), hoặc 5.000–500.000 và là bội số 1.000. Sai → 400.' }, aliases: { type: 'array', description: 'Tuỳ chọn. Tên mới cho từng token; thiếu / rỗng → giữ tên gốc.', items: { type: 'object', properties: { token: { type: 'string', example: '{NV1}' }, aliasName: { type: 'string' } } } } } } } } }, responses: { 200: { description: '{ listing } — kèm `cover` (StoryCover; ảnh lấy từ listings.cover_image_key, không có thì bìa của bản đang bán)' }, 403: { description: 'Chưa xác thực email' } } } },
    '/moderation/sellers': { get: { tags: ['Moderation'], summary: '[Specialist] Hồ sơ người bán theo trạng thái (?status=pending)', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ sellers }' } } } },
    '/moderation/sellers/{userId}/decision': { post: { tags: ['Moderation'], summary: '[Specialist] Duyệt / từ chối hồ sơ người bán', security: [{ BearerAuth: [] }], parameters: [{ name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['approve'], properties: { approve: { type: 'boolean' } } } } } }, responses: { 200: { description: '{ seller }' } } } },
    '/moderation/submissions': { get: { tags: ['Moderation'], summary: '[Specialist] Hàng đợi truyện chờ duyệt (cũ nhất trước)', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ queue: [{ reviewId, reviewType, versionNo, previousVersion: { listingId, title, status, purchaseCount } | null, listingId, title, seller, priceVnd, claimedBy }] }\n\n`previousVersion` khác null = lượt nộp phiên bản cập nhật (Web tách tab riêng). `changes`: { edited, added, removed, unchanged, changed, previousPriceVnd, descriptionChanged } | null.' } } } },
    '/moderation/submissions/{reviewId}/claim': { post: { tags: ['Moderation'], summary: '[Specialist] Nhận bài (giữ 30 phút)', description: 'Người khác đang giữ → 409.', security: [{ BearerAuth: [] }], parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: 'chi tiết lượt duyệt' } } } },
    '/moderation/submissions/{reviewId}': { get: { tags: ['Moderation'], summary: '[Specialist] Chi tiết lượt duyệt: truyện (tên chung), giá bán, trang đã xem, tiến độ', description: 'Checklist sư phạm chỉ hiển thị trên web, API không trả / không lưu. `listing.priceVnd` là giá Specialist duyệt cùng truyện. `progress = { pagesTotal, pagesViewed, canApprove }`.', security: [{ BearerAuth: [] }], parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ review, listing: { …, priceVnd, versionNo }, seller, story, previous, pageViews, progress }\n\n`previous`: phiên bản ngay trước để so sánh — { listingId, title, description, priceVnd, status, versionNo, pages: [{ pageOrder, contentText (token {NVx}) }], characters: [{ token, name }], diff: { pages: [{ status, pageId, pageOrder, previousPageId, previousPageOrder, previousText, checkpointChanged }], summary } } | null (bản gốc).' } } } },
    '/moderation/submissions/{reviewId}/pages/{pageId}/view': { post: { tags: ['Moderation'], summary: '[Specialist] Đánh dấu đã xem trang (+ nhận xét)', security: [{ BearerAuth: [] }], parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'pageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { comment: { type: 'string' } } } } } }, responses: { 200: { description: 'chi tiết lượt duyệt' } } } },
    '/moderation/submissions/{reviewId}/decision': { post: { tags: ['Moderation'], summary: '[Specialist] Quyết định', description: 'Lượt nộp bán: approved | changes_requested | rejected. Lượt hậu kiểm (report_followup / random_audit): approved = giữ / bán lại, taken_down = gỡ hẳn (archived + tự cảnh cáo). approved chỉ khi đã xem 100% trang; quyết định khác bắt buộc nhận xét. Body chỉ gồm decision / comment / issueStrike — gửi kèm trường khác (vd. checklist) → 400.', security: [{ BearerAuth: [] }], parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['decision'], properties: { decision: { type: 'string', enum: ['approved', 'changes_requested', 'rejected', 'taken_down'] }, comment: { type: 'string' }, issueStrike: { type: 'boolean', description: 'rejected + true → cảnh cáo nguồn rejection' } }, additionalProperties: false } } } }, responses: { 200: { description: 'chi tiết lượt duyệt' } } } },

    // ---- MARKET + RUT TIEN (rev8 luong 4, 6) ----
    '/market/listings': { get: { tags: ['Market'], summary: 'Truyện đang bán (chỉ published)', security: [{ BearerAuth: [] }], parameters: [{ name: 'search', in: 'query', schema: { type: 'string' } }, { name: 'competency', in: 'query', schema: { type: 'string' }, description: 'Mã năng lực CASEL: theo chuyện mẫu, hoặc theo kỹ năng chính khi truyện không có chuyện mẫu (Kể chuyện nhà mình)' }, { name: 'age', in: 'query', schema: { type: 'string' }, description: 'Chỉ truyện có chuyện mẫu (độ tuổi lấy từ chuyện mẫu)' }, { name: 'priceMin', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Giá tối thiểu (VND, gồm cả mức này)' }, { name: 'priceMax', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Giá tối đa (VND); priceMax=0 → chỉ truyện miễn phí' }, { name: 'narration', in: 'query', schema: { type: 'string', enum: ['all', 'with', 'without'] } }, { name: 'sort', in: 'query', schema: { type: 'string', enum: ['best_selling', 'newest', 'rating', 'price_asc'], default: 'best_selling' }, description: 'best_selling: lượt mua (trả tiền + nhận miễn phí, = purchaseCount trên thẻ) giảm dần → điểm đánh giá → số lượt đánh giá → mới duyệt' }, { name: 'page', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: '{ items: [{ id, title, topic, entry, primarySkill: { name, competency } | null, competency, cover: StoryCover, totalPages, priceVnd, seller, purchaseCount, owned }], pagination }' } } } },
    '/market/listings/{listingId}': { get: { tags: ['Market'], summary: 'Chi tiết truyện đang bán + trang đầu xem trước (tên chung)', security: [{ BearerAuth: [] }], parameters: [{ name: 'listingId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ listing } — kèm `cover` (StoryCover; ảnh lấy từ listings.cover_image_key, không có thì bìa của bản đang bán); `myReport`: { category, status, createdAt } | null — báo cáo của chính người xem; `versionNo` (1 = bản gốc), `previousListingId`; `latestVersion`: { id, versionNo } | null — phiên bản mới nhất đang bán nếu khác bản này; `previousVersion`: { id, versionNo } | null — phiên bản ngay trước nếu còn bán' } } } },
    '/market/sellers/{sellerId}': { get: { tags: ['Market'], summary: '[Auth] Hồ sơ công khai người bán + truyện đang bán', description: 'Tổng lượt bán, điểm đánh giá trung bình, số truyện. Chỉ người bán đang hoạt động (approved).', security: [{ BearerAuth: [] }], parameters: [{ name: 'sellerId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ seller, items }' } } } },
    '/market/owned': { get: { tags: ['Market'], summary: '[Parent] Truyện đã mua / nhận (entitlement)', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ items }' } } } },
    '/market/checkout': { post: { tags: ['Market'], summary: '[Parent] Mua / nhận truyện', description: 'Giá + tỉ lệ người bán (80%) chốt vào order_item. 0đ → nhận ngay. Có giá → link payOS, trả về /parent/marketplace/result?orderId=…; trạng thái qua GET /payments/orders/{orderId}. Mua truyện của mình → 422; đã có → 409.', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['listingId'], properties: { listingId: { type: 'string', format: 'uuid' } } } } } }, responses: { 200: { description: '{ order, checkoutUrl }' }, 403: { description: 'Chưa xác thực email' } } } },
    '/sellers/me/earnings': { get: { tags: ['Publishing'], summary: '[Seller] Doanh thu: chờ (giữ 3 ngày) / rút được / đang rút, tài khoản nhận, lịch sử', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ balance, bank, withdrawals, ledger, minWithdrawalVnd }' } } } },
    '/sellers/me/bank': { put: { tags: ['Publishing'], summary: '[Seller] Tài khoản nhận tiền', description: 'Số tài khoản mã hoá AES-256-GCM khi lưu, chỉ trả số che. Đổi tài khoản → chặn rút 24 giờ.', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['bankBin', 'bankName', 'accountNumber', 'accountHolder'], properties: { bankBin: { type: 'string', example: '970416' }, bankName: { type: 'string' }, accountNumber: { type: 'string' }, accountHolder: { type: 'string' } } } } } }, responses: { 200: { description: '{ bank }' } } } },
    '/sellers/me/withdrawals': { post: { tags: ['Publishing'], summary: '[Seller] Yêu cầu rút tiền', description: 'Tối thiểu market.min_withdrawal_vnd; giữ tiền (available → locked); mỗi lúc một yêu cầu chưa xong.', security: [{ BearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['amountVnd'], properties: { amountVnd: { type: 'integer' } } } } } }, responses: { 200: { description: '{ withdrawal }' }, 403: { description: 'Chưa xác thực email' } } } },
    '/sellers/me/withdrawals/{id}': { delete: { tags: ['Publishing'], summary: '[Seller] Huỷ yêu cầu rút (khi Admin chưa duyệt)', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ withdrawal }' } } } },
    '/admin/withdrawals': { get: { tags: ['Admin Withdrawals'], summary: '[Admin] Yêu cầu rút tiền theo trạng thái', description: 'Trạng thái requested trả số tài khoản đầy đủ (giải mã) + bankBin để Admin chuyển khoản; trạng thái khác chỉ số che.', security: [{ BearerAuth: [] }], parameters: [{ name: 'status', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: '{ withdrawals }' } } } },
    '/admin/withdrawals/{id}/mark-paid': { post: { tags: ['Admin Withdrawals'], summary: '[Admin] Đã chuyển khoản tay → paid', description: 'Admin tự chuyển khoản bằng app ngân hàng rồi gọi API này: trừ tiền đang giữ. Gọi lại → 409 (không trừ hai lần).', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { bankTransactionRef: { type: 'string', maxLength: 100, description: 'Mã giao dịch ngân hàng (tuỳ chọn, để đối soát)' } } } } } }, responses: { 200: { description: '{ withdrawal }' } } } },
    '/admin/withdrawals/{id}/reject': { post: { tags: ['Admin Withdrawals'], summary: '[Admin] Từ chối (bắt buộc lý do) → trả tiền', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['reason'], properties: { reason: { type: 'string' } } } } } }, responses: { 200: { description: '{ withdrawal }' } } } },

    // ---- PAYMENTS (payOS, rev8) ----
    '/payments/plans/checkout': {
      post: {
        tags: ['Payments'],
        summary: '[Parent] Mua gói credit qua payOS',
        description: 'Tạo đơn `pending` (hạn 15 phút) + link payOS; FE chuyển người dùng tới `checkoutUrl`. payOS trả về `<WEB_URL>/parent/billing/result?orderId=…`. Trả tiền xong: cộng `credits` của gói vào ví (credit không hết hạn, cộng dồn); lần đầu mua gói có phí mở tài khoản Gia đình vĩnh viễn. Gói FREE (quà đăng ký) không mua được → 422. Gói credit không hoàn tiền.',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['planId'], properties: { planId: { type: 'string', format: 'uuid' } } } } } },
        responses: { 201: { description: '{ order, checkoutUrl }' }, 403: { description: 'Chưa xác thực email' }, 404: { description: 'Không có gói' }, 502: { description: 'payOS lỗi' } },
      },
    },
    '/payments/orders/{orderId}': {
      get: {
        tags: ['Payments'],
        summary: '[Parent] Trạng thái đơn — BE tự hỏi lại payOS khi đơn chưa xong',
        description: 'Trang kết quả thanh toán gọi endpoint này (không tin query string của returnUrl). payOS báo PAID (đủ tiền) → giao hàng; CANCELLED / EXPIRED → đóng đơn. Idempotent với webhook.',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: '{ order: { id, status: pending|paid|failed|cancelled|expired, totalVnd, items } }' } },
      },
    },
    '/payments/payos/webhook': {
      post: {
        tags: ['Payments'],
        summary: '[payOS] Webhook thanh toán (không token, xác thực bằng chữ ký)',
        description: 'Đăng ký `<API công khai>/api/v1/payments/payos/webhook` trên my.payos.vn khi API đã public. Luôn trả 200 (kể cả chữ ký sai — đã ghi webhook_logs) để payOS không gửi lại vô hạn; chỉ giao hàng khi chữ ký đúng, code 00, đủ tiền, đơn pending/expired.',
        responses: { 200: { description: '{ ok, processed, reason }' } },
      },
    },

    // ---- KID MODE (rev8) — token `kid_session` tu POST /auth/kid-mode/enter ----
    '/kid/me': { get: { tags: ['Kid Mode'], summary: '[Kid Session] Hồ sơ bé đang dùng máy', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ child }' }, 403: { description: 'Không phải token Kid Mode' } } } },
    '/kid/bookshelf': { get: { tags: ['Kid Mode'], summary: '[Kid Session] Tủ sách của bé (chỉ truyện đã sẵn sàng: hoàn tất + đủ giọng đọc)', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ items: [{ storyId, title, cover: StoryCover, coverImageUrl (= cover.imageUrl), totalPages, readingProgress }] }' } } } },
    '/kid/ui-audio': { get: { tags: ['Kid Mode'], summary: '[Kid Session] Câu đọc dùng chung (tên cảm xúc, câu nhắc)', security: [{ BearerAuth: [] }], responses: { 200: { description: '{ assets: { <key>: { text, audioUrl } } }' } } } },
    '/kid/sessions': {
      post: {
        tags: ['Kid Mode'],
        summary: '[Kid Session] Bắt đầu / tiếp tục lượt đọc',
        description: 'Truyện phải nằm trong tủ sách của bé và **sẵn sàng cho trẻ** (422 kèm tiến độ giọng đọc nếu chưa). Có lượt `in_progress` thì tiếp tục; không thì tạo lượt mới, `isFirstPlay` = bé chưa từng đọc truyện này (chỉ lượt đầu được chấm EQ). Nội dung trả về **không có đáp án** (answerEmotion, isCorrect, role, feedback); chữ đã thay tên thật.',
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['storyId'], properties: { storyId: { type: 'string', format: 'uuid' } } } } } },
        responses: { 201: { description: '{ session, story: { pages[{ id, pageOrder, text, audioUrl, imageUrl }], checkpoints[{ id, afterPageId, type, question, questionAudioUrl, options[{ id, text, textAudioUrl }], result }] } }' }, 404: { description: 'Truyện không có trong tủ sách của bé' }, 422: { description: 'Truyện chưa sẵn sàng' } },
      },
    },
    '/kid/sessions/{sessionId}': { get: { tags: ['Kid Mode'], summary: '[Kid Session] Nội dung + câu đã trả lời của lượt đọc', security: [{ BearerAuth: [] }], parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ session, story }' } } } },
    '/kid/sessions/{sessionId}/progress': { put: { tags: ['Kid Mode'], summary: '[Kid Session] Lưu trang đang đọc', security: [{ BearerAuth: [] }], parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['pageId'], properties: { pageId: { type: 'string', format: 'uuid' } } } } } }, responses: { 200: { description: '{ session }' } } } },
    '/kid/sessions/{sessionId}/answers': {
      post: {
        tags: ['Kid Mode'],
        summary: '[Kid Session] Bé trả lời điểm dừng — BE chấm',
        description: 'Cảm xúc: `emotion`; vị trí người khác / giải quyết tình huống: `optionId`; liên hệ bản thân: chỉ `checkpointId`. Sai lần đầu (cảm xúc / vị trí) → `done: false` + `hint`; gửi lần nữa → `done: true`, sai thì kèm `answer`. Giải quyết tình huống trả `feedback`. Chỉ lần chọn đầu được chấm; điểm lấy từ phiên bản mẫu của Specialist gắn vào điểm dừng (đúng/sai 1/0, hoặc điểm theo vai của phiên bản), không cố định 1 / 0,5 / 0. Lưu `skillId`, `subSkillId`, `templateVersionId` vào checkpoint_answers; điểm dừng không chấm (liên hệ bản thân, `scored=false`, bị cờ `excluded`, truyện tự viết / truyện cũ không có phiên bản) lưu `score` null. Không còn ghi eq_competency_stats; báo cáo chỉ tính lượt đọc đầu. Gửi lại câu đã xong → trả kết quả cũ.',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['checkpointId'], properties: { checkpointId: { type: 'string', format: 'uuid' }, emotion: { type: 'string', enum: ['happy', 'sad', 'angry', 'scared', 'neutral'] }, optionId: { type: 'string', format: 'uuid' }, skipped: { type: 'boolean' }, timeToFirstMs: { type: 'integer' }, questionReplays: { type: 'integer' } } } } } },
        responses: { 200: { description: '{ result: { checkpointId, done, correct, attempts, hint?, hintAudioUrl?, answer?, feedback?, feedbackAudioUrl? } }' }, 400: { description: 'Lựa chọn sai kiểu điểm dừng' }, 409: { description: 'Lượt đọc đã kết thúc' } },
      },
    },
    '/kid/sessions/{sessionId}/complete': { post: { tags: ['Kid Mode'], summary: '[Kid Session] Đọc xong (idempotent)', security: [{ BearerAuth: [] }], parameters: [{ name: 'sessionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: '{ session }' } } } },

    '/subscriptions/me/credit-history': { get: { tags: ['Plans'], summary: '[Auth] Lịch sử credit cộng / trừ (sổ cái)', description: 'Mới nhất trước. Bỏ dòng credit_consume (0 credit). context: { kind: ai, requestType, storyTitle, characterName } | { kind: welcome } (quà đăng ký) | { kind: pack, planName } (mua gói credit) | { kind: plan, planName } (kỳ gói cũ, trước 2026-12-07).', security: [{ BearerAuth: [] }], parameters: [{ name: 'page', in: 'query', schema: { type: 'integer', default: 1 } }, { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 50 } }], responses: { 200: { description: '{ entries, pagination }' } } } },
    '/subscriptions/me': {
      get: {
        tags: ['Plans & Subscriptions'],
        summary: '[Parent] Hạng tài khoản, số dư credit và định mức đang dùng',
        description: 'Trả { tier: free|family, familyUnlockedAt, creditBalance, limits: { maxChildren, maxCharacters, canSell }, usage: { childrenCount, charactersCount } }.\nTài khoản Gia đình = đã mua ít nhất một gói credit có phí (mở vĩnh viễn, không mua thêm vẫn giữ). Credit không hết hạn, cộng dồn. Không còn tặng credit hằng tháng: chỉ tặng một lần khi đăng ký.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Lấy thông tin gói thành viên hiện tại thành công' },
        },
      },
    },

    // ==========================================
    // Paths tach file (src/docs/paths/*.paths.js)
    // ==========================================
    ...storiesPaths,
    ...specialistPaths,
    ...monitoringPaths,
    ...adminPaths,
    ...reviewsPaths,
    ...checkpointReviewPaths,
    ...eqReportPaths,

    // =========================================================================
    // Content Library: UI Audio Assets
    // =========================================================================
    '/ui-audio-assets': {
      get: {
        tags: ['Content Library'],
        summary: 'Lấy danh sách tài nguyên âm thanh giao diện',
        parameters: [
          { name: 'lang', in: 'query', schema: { type: 'string', default: 'vi' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: { description: 'Danh sách âm thanh giao diện' },
        },
      },
      post: {
        tags: ['Content Library'],
        summary: '[Specialist / Admin] Tạo mới âm thanh giao diện',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['key', 'textContent', 'audioKey'],
                properties: {
                  key: { type: 'string', example: 'PROMPT_CHOOSE_BRANCH' },
                  lang: { type: 'string', default: 'vi', example: 'vi' },
                  textContent: { type: 'string', example: 'Bây giờ bạn nhỏ hãy chọn xem chuyện gì sẽ xảy ra tiếp theo nhé!' },
                  audioKey: { type: 'string', example: 'ui-audio/choose-branch-vi.mp3' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Tạo mới thành công' },
        },
      },
    },

    '/ui-audio-assets/by-key/{key}': {
      get: {
        tags: ['Content Library'],
        summary: 'Lấy âm thanh giao diện theo mã key và ngôn ngữ',
        parameters: [
          { name: 'key', in: 'path', required: true, schema: { type: 'string' }, example: 'PROMPT_CHOOSE_BRANCH' },
          { name: 'lang', in: 'query', schema: { type: 'string', default: 'vi' } },
        ],
        responses: {
          200: { description: 'Chi tiết file âm thanh' },
        },
      },
    },

    '/ui-audio-assets/{id}': {
      get: {
        tags: ['Content Library'],
        summary: 'Lấy chi tiết âm thanh giao diện theo ID',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: { description: 'Chi tiết âm thanh' },
        },
      },
      put: {
        tags: ['Content Library'],
        summary: '[Specialist / Admin] Cập nhật âm thanh giao diện',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  lang: { type: 'string' },
                  textContent: { type: 'string' },
                  audioKey: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Cập nhật thành công' },
        },
      },
      delete: {
        tags: ['Content Library'],
        summary: '[Specialist / Admin] Xóa âm thanh giao diện',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: { description: 'Xóa thành công' },
        },
      },
    },

    // =========================================================================
    // Content Library: Stats & Bulk Keywords
    // =========================================================================
    '/content-library/stats': {
      get: {
        tags: ['Content Library'],
        summary: '[Specialist / Admin] Thống kê toàn bộ tài nguyên Content Library',
        description: 'Số file âm thanh giao diện và từ khóa cấm: `{ uiAudioAssets: { total }, blockedKeywords: { total, active, inactive } }`.',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Báo cáo thống kê tổng hợp' },
        },
      },
    },

  },
};

export default swaggerSpec;
