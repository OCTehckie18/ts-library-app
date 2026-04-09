export const typeDefs = `#graphql
  type Book {
    id: ID!
    title: String!
    author: String!
    isbn: String!
    category: String!
    totalCopies: Int!
    availableCopies: Int!
    description: String
    tags: [String!]
    # ELibrary PDF fields
    bookId: String!
    pdfUrl: String
    uploadedBy: String!
    downloadAllowed: Boolean!
    fileSize: Int
    pageCount: Int
    uploadedAt: String
    maxBorrowDays: Int!
  }

  type BorrowRecord {
    id: ID!
    userId: String!
    bookId: ID!
    book: Book
    borrowDate: String!
    dueDate: String!
    returnDate: String
    status: String!
    durationDays: Int!
    autoExpired: Boolean!
    # Computed: milliseconds remaining until due
    msRemaining: Float
  }

  type DownloadRequest {
    id: ID!
    bookId: ID!
    book: Book
    requesterId: String!
    uploaderId: String!
    status: String!
    createdAt: String!
    respondedAt: String
  }

  type PaginationMeta {
    page: Int!
    limit: Int!
    total: Int!
    totalPages: Int!
    hasNext: Boolean!
    hasPrev: Boolean!
  }

  type PaginatedBooks {
    data: [Book!]!
    pagination: PaginationMeta!
  }

  type PaginatedBorrows {
    data: [BorrowRecord!]!
    pagination: PaginationMeta!
  }

  type Query {
    books(
      page: Int
      limit: Int
      category: String
      search: String
    ): PaginatedBooks!

    book(id: ID!): Book
    bookByBookId(bookId: String!): Book

    myBorrows(page: Int, limit: Int): PaginatedBorrows!
    # Active (non-expired) borrows for dashboard
    myActiveBorrows: [BorrowRecord!]!

    # Download permission queries
    myDownloadRequests: [DownloadRequest!]!
    pendingDownloadRequests: [DownloadRequest!]!
  }

  type Mutation {
    # Book upload creates the Book record; actual file is uploaded via REST /upload
    createBook(
      title: String!
      author: String!
      category: String!
      description: String
      isbn: String
      maxBorrowDays: Int
    ): Book!

    # Toggle download permission (uploader only)
    setDownloadPermission(bookId: ID!, allowed: Boolean!): Book!

    # Borrow a PDF for 1 to 21 days (student chosen)
    borrowBook(bookId: ID!, durationDays: Int!): BorrowRecord!
    returnBook(borrowId: ID!): BorrowRecord!

    # Download permission flow
    requestDownload(bookId: ID!): DownloadRequest!
    respondDownload(requestId: ID!, approve: Boolean!): DownloadRequest!
  }
`;
