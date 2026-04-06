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

  type Query {
    books(
      page: Int
      limit: Int
      category: String
      search: String
    ): PaginatedBooks!
    
    book(id: ID!): Book
    
    myBorrows: [BorrowRecord!]!
  }

  type Mutation {
    borrowBook(bookId: ID!): BorrowRecord!
    returnBook(borrowId: ID!): BorrowRecord!
  }
`;
