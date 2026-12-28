#import "FoliflipPdfFile.h"

static NSMutableDictionary<NSString *, FoliflipPdfFile *> *all;

@implementation FoliflipPdfFile

+ (void)initialize
{
  if (self == FoliflipPdfFile.class) all = [NSMutableDictionary new];
}

+ (FoliflipPdfFile *)fileOf:(NSString *)id
{
  @synchronized(all) {
    return all[id];
  }
}

+ (void)keep:(FoliflipPdfFile *)file as:(NSString *)id
{
  @synchronized(all) {
    all[id] = file;
  }
}

+ (FoliflipPdfFile *)take:(NSString *)id
{
  @synchronized(all) {
    FoliflipPdfFile *file = all[id];
    [all removeObjectForKey:id];
    return file;
  }
}

- (instancetype)initWithDocument:(PDFDocument *)document
{
  if (self = [super init]) {
    _document = document;
    _jobs = [NSOperationQueue new];
    _jobs.maxConcurrentOperationCount = 1;
    _jobs.qualityOfService = NSQualityOfServiceUserInitiated;
  }
  return self;
}

- (void)close:(void (^)(void))done
{
  [_jobs cancelAllOperations];
  [_jobs addOperationWithBlock:^{
    self->_document = nil;
    done();
  }];
}

@end

CGAffineTransform FoliflipPdfUpright(CGPDFPageRef page, CGSize *size)
{
  CGRect box = CGRectIntersection(CGPDFPageGetBoxRect(page, kCGPDFCropBox), CGPDFPageGetBoxRect(page, kCGPDFMediaBox));
  if (CGRectIsEmpty(box)) box = CGPDFPageGetBoxRect(page, kCGPDFMediaBox);
  CGFloat x = CGRectGetMinX(box), y = CGRectGetMinY(box), w = CGRectGetWidth(box), h = CGRectGetHeight(box);
  if (!isfinite(x + y + w * h)) w = h = 0; // a damaged box
  int turned = ((CGPDFPageGetRotationAngle(page) % 360) + 360) % 360;
  *size = turned % 180 ? CGSizeMake(h, w) : CGSizeMake(w, h);
  switch (turned) {
    case 90:
      return CGAffineTransformMake(0, 1, 1, 0, -y, -x);
    case 180:
      return CGAffineTransformMake(-1, 0, 0, 1, w + x, -y);
    case 270:
      return CGAffineTransformMake(0, -1, -1, 0, h + y, w + x);
    default:
      return CGAffineTransformMake(1, 0, 0, -1, -x, h + y);
  }
}
