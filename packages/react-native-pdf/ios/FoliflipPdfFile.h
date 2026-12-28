#import <PDFKit/PDFKit.h>

NS_ASSUME_NONNULL_BEGIN

/** An open file. PDFKit is not for several threads at once, so each file has one line of jobs. */
@interface FoliflipPdfFile : NSObject

@property (nonatomic, readonly) PDFDocument *document;
@property (nonatomic, readonly) NSOperationQueue *jobs;

- (instancetype)initWithDocument:(PDFDocument *)document;

/** What is being drawn ends first. */
- (void)close:(void (^)(void))done;

/** The open files, by their id, for the pages to find them. */
+ (nullable FoliflipPdfFile *)fileOf:(NSString *)id;
+ (void)keep:(FoliflipPdfFile *)file as:(NSString *)id;
/** Forgets a file, and gives it to be closed. */
+ (nullable FoliflipPdfFile *)take:(NSString *)id;

@end

/** From the coordinates of the file to the page as it is seen, turned and cut, in points from its top left corner. */
CGAffineTransform FoliflipPdfUpright(CGPDFPageRef page, CGSize *size);

NS_ASSUME_NONNULL_END
