import { IExecuteFunctions, INode, INodeExecutionData } from 'n8n-workflow';
import { PdfPro } from '../nodes/PdfPro/PdfPro.node';
import { PDFDocument } from 'pdf-lib';

describe('PdfPro Node', () => {
    let pdfPro: PdfPro;
    let mockExecuteFunctions: IExecuteFunctions;
    let mockNode: INode;

    beforeEach(() => {
        pdfPro = new PdfPro();
        mockNode = {
            id: 'test-node',
            name: 'PDF Pro',
            type: 'n8n-nodes-pdf-pro.pdfPro',
            typeVersion: 1,
            position: [0, 0],
            parameters: {},
        };

        mockExecuteFunctions = {
            getNode: () => mockNode,
            getInputData: jest.fn(),
            getNodeParameter: jest.fn(),
            helpers: {
                getBinaryDataBuffer: jest.fn(),
                prepareBinaryData: jest.fn(),
            },
            continueOnFail: () => false,
        } as unknown as IExecuteFunctions;
    });

    describe('Merge Operation', () => {
        it('should merge two PDFs', async () => {
            // Create 2 dummy PDFs
            const doc1 = await PDFDocument.create();
            doc1.addPage([100, 100]);
            const pdf1Bytes = await doc1.save();

            const doc2 = await PDFDocument.create();
            doc2.addPage([100, 100]);
            const pdf2Bytes = await doc2.save();

            const inputData: INodeExecutionData[] = [
                { json: {}, binary: { data: { data: '', mimeType: 'application/pdf' } } },
                { json: {}, binary: { data: { data: '', mimeType: 'application/pdf' } } },
            ];

            (mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
            (mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param) => {
                if (param === 'operation') return 'merge';
                if (param === 'binaryPropertyName') return 'data';
                return undefined;
            });

            // Mock binary data retrieval
            (mockExecuteFunctions.helpers.getBinaryDataBuffer as jest.Mock)
                .mockReturnValueOnce(Buffer.from(pdf1Bytes))
                .mockReturnValueOnce(Buffer.from(pdf2Bytes));

            // Mock prepare binary
            (mockExecuteFunctions.helpers.prepareBinaryData as jest.Mock).mockImplementation((buffer) => ({
                data: buffer.toString('base64'),
                mimeType: 'application/pdf',
            }));

            const result = await pdfPro.execute.call(mockExecuteFunctions);

            expect(result).toHaveLength(1);
            expect(result[0]).toHaveLength(1);
            expect(result[0][0].json).toHaveProperty('pageCount', 2); // 1 page + 1 page
        });
    });

    describe('Metadata Operation', () => {
        it('should extract metadata', async () => {
            const doc = await PDFDocument.create();
            doc.setTitle('Test Document');
            doc.setAuthor('Jest User');
            const pdfBytes = await doc.save();

            const inputData: INodeExecutionData[] = [
                { json: {}, binary: { data: { data: '', mimeType: 'application/pdf' } } },
            ];

            (mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
            (mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param) => {
                if (param === 'operation') return 'getMetadata';
                if (param === 'binaryPropertyName') return 'data';
                return undefined;
            });

            (mockExecuteFunctions.helpers.getBinaryDataBuffer as jest.Mock).mockReturnValue(Buffer.from(pdfBytes));

            const result = await pdfPro.execute.call(mockExecuteFunctions);

            expect(result[0][0].json).toHaveProperty('metadata');
            expect((result[0][0].json.metadata as any).title).toBe('Test Document');
            expect((result[0][0].json.metadata as any).author).toBe('Jest User');
        });
    });
});
