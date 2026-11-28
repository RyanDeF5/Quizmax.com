import Foundation
import PDFKit
let data = FileHandle.standardInput.readDataToEndOfFile()
guard let pdf = PDFDocument(data: data) else { exit(1) }
for page in 0..<pdf.pageCount {
    if let text = pdf.page(at: page)?.string { print(text) }
}

